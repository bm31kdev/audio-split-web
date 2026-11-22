from __future__ import annotations

import asyncio
import logging
import shutil
import tempfile
from contextlib import ExitStack, asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool
from starlette.exceptions import HTTPException as StarletteHTTPException

from . import diagnostics, project_routes
from .config import (
    MAX_LIBRARY_BODY_BYTES, MAX_PROJECT_ARCHIVE_BYTES, MAX_UPLOAD_BYTES, MIN_FREE_DISK_BYTES, ROOT,
)
from .diagnostic_routes import router as diagnostic_router
from .errors import (
    ErrorCode, StudioError, classify_exception, error_response, handle_http_error,
    handle_unexpected_error, handle_validation_error,
)
from .project_routes import router as project_router
from .separation_routes import router as separation_router
from .transform_routes import router as transform_router

@asynccontextmanager
async def application_lifespan(_app: FastAPI):
    recovered, discarded = await run_in_threadpool(project_routes.recover_interrupted_project_writes)
    project_routes.project_recovery_status = {"restored": recovered, "discarded": discarded}
    if recovered or discarded:
        logging.getLogger(__name__).info(
            "Project library recovery complete: restored %s staged project(s), removed %s incomplete temporary save(s).",
            recovered,
            discarded,
        )
    try:
        yield
    finally:
        diagnostics.journal.close()


app = FastAPI(title="AudioSplit Studio", version="1.7.15", lifespan=application_lifespan)
app.add_exception_handler(StarletteHTTPException, handle_http_error)
app.add_exception_handler(RequestValidationError, handle_validation_error)
app.add_exception_handler(OSError, handle_unexpected_error)
app.add_exception_handler(MemoryError, handle_unexpected_error)
app.add_exception_handler(Exception, handle_unexpected_error)
app.mount("/static", StaticFiles(directory=ROOT / "app" / "static"), name="static")
app.mount("/logo", StaticFiles(directory=ROOT / "logo"), name="logo")


class RequestBodyLimitMiddleware:
    """Bound upload and project request bodies before Starlette spools them."""

    def __init__(self, application):
        self.application = application

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.application(scope, receive, send)
            return

        method, path = scope.get("method"), scope.get("path", "")
        audio_upload = method == "POST" and path == "/api/separate"
        archive_upload = method == "POST" and path.endswith("/projects/import")
        if audio_upload:
            limit = MAX_UPLOAD_BYTES + 1_000_000  # File plus multipart fields/boundaries.
        elif archive_upload:
            limit = MAX_PROJECT_ARCHIVE_BYTES + 1_000_000
        elif method == "POST" and path == "/api/diagnostics/browser":
            limit = 64 * 1024
        elif path.startswith("/api/library/") and method in {"POST", "PUT", "PATCH"}:
            limit = MAX_LIBRARY_BODY_BYTES
        else:
            await self.application(scope, receive, send)
            return

        request = Request(scope)
        too_large = StudioError(ErrorCode.FILE, status=413, messages=(
            "Le fichier ou les données dépassent la taille autorisée pour cet envoi.",
            "The file or data exceeds the size allowed for this upload.",
        ), technical=f"Request body exceeds the {limit}-byte limit.")

        async def receive_upload(spool):
            total = 0
            next_disk_check = 16 * 1024 * 1024
            while True:
                message = await receive()
                if message["type"] == "http.disconnect":
                    return None
                if message["type"] != "http.request":
                    continue
                chunk = message.get("body", b"")
                total += len(chunk)
                if total > limit:
                    raise too_large
                if (audio_upload or archive_upload) and total >= next_disk_check:
                    next_disk_check = total + 16 * 1024 * 1024
                    if shutil.disk_usage(tempfile.gettempdir()).free < MIN_FREE_DISK_BYTES + len(chunk):
                        raise StudioError(ErrorCode.DISK, technical="Temporary upload storage is full.")
                if chunk:
                    spool.write(chunk)
                if not message.get("more_body", False):
                    return total

        with ExitStack() as resources:
            try:
                content_length = request.headers.get("content-length")
                if content_length:
                    try:
                        declared_size = int(content_length)
                        if declared_size < 0:
                            raise ValueError
                    except ValueError:
                        raise StudioError(ErrorCode.INVALID_REQUEST, technical="Invalid Content-Length header.") from None
                    if declared_size > limit:
                        raise too_large
                    if audio_upload or archive_upload:
                        spool_free = shutil.disk_usage(tempfile.gettempdir()).free
                        if spool_free < declared_size * 2 + MIN_FREE_DISK_BYTES:
                            raise StudioError(ErrorCode.DISK, technical="Not enough temporary disk space for the declared upload size.")
                spool = resources.enter_context(tempfile.SpooledTemporaryFile(max_size=1024 * 1024, mode="w+b"))
                total = await receive_upload(spool)
                if total is None:
                    return
                spool.seek(0)
            except StudioError as exc:
                await error_response(request, exc)(scope, receive, send)
                return
            except (OSError, MemoryError) as exc:
                error = StudioError(classify_exception(exc), technical="Could not spool the request body.")
                await error_response(request, error, exc)(scope, receive, send)
                return
            sent_final = False

            async def replay_receive():
                nonlocal sent_final
                if sent_final:
                    return {"type": "http.disconnect"}
                chunk = await asyncio.to_thread(spool.read, 64 * 1024)
                sent_final = spool.tell() >= total
                return {"type": "http.request", "body": chunk, "more_body": not sent_final}

            await self.application(scope, replay_receive, send)


@app.middleware("http")
async def protect_local_mutations(request, call_next):
    """Restrict write requests to the loopback origin used by the local UI."""
    if request.method in {"POST", "PUT", "PATCH", "DELETE"}:
        host = request.url.hostname
        origin = request.headers.get("origin")
        host_header = request.headers.get("host", "")
        if host not in {"127.0.0.1", "localhost"} or not origin or origin.lower() != f"http://{host_header.lower()}":
            return error_response(request, StudioError(ErrorCode.FORBIDDEN))
    return await call_next(request)


@app.middleware("http")
async def add_browser_security_headers(request, call_next):
    """Keep the local UI same-origin and prevent framing/content sniffing."""
    response = await call_next(request)
    response.headers.setdefault(
        "Content-Security-Policy",
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
        "img-src 'self' data:; media-src 'self' blob:; worker-src 'self'; connect-src 'self'; "
        "object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
    )
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    response.headers.setdefault("Cross-Origin-Resource-Policy", "same-origin")
    if request.url.path == "/" or request.url.path.startswith("/static/"):
        response.headers.setdefault("Cache-Control", "no-cache")
    return response




@app.get("/")
def home():
    # The application shell loads static modules and component fragments itself.
    return FileResponse(ROOT / "app" / "static" / "index.html")


app.include_router(separation_router)
app.include_router(project_router)
app.include_router(transform_router)
app.include_router(diagnostic_router)


# Keep this outermost so streamed request bodies are limited before FastAPI's
# multipart parser writes upload data to its temporary spool.
app = RequestBodyLimitMiddleware(app)
