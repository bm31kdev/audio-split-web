from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from .api.middleware.request_body import RequestBodyLimitMiddleware
from .api.middleware.security import register_security_middleware
from starlette.exceptions import HTTPException as StarletteHTTPException

from .services import diagnostics
from .version import APP_VERSION
from .api.routes import projects as project_routes
from .api.routes.project_archives import router as project_archive_router
from .services.project_files import recover_interrupted_project_writes
from .config import ROOT
from .api.routes.diagnostics import router as diagnostic_router
from .api.routes.models import router as model_router
from .errors import (
    handle_http_error,
    handle_unexpected_error, handle_validation_error,
)
from .api.routes.projects import router as project_router
from .api.routes.separation import router as separation_router
from .api.routes.transforms import router as transform_router

@asynccontextmanager
async def application_lifespan(_app: FastAPI):
    # Recovery only scans local project manifests and is intentionally kept
    # synchronous here. Sending this short operation through AnyIO's worker
    # pool makes Starlette's TestClient hang during lifespan startup on some
    # Windows/AnyIO combinations.
    recovered, discarded = recover_interrupted_project_writes()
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


app = FastAPI(title="AudioSplit Studio", version=APP_VERSION, lifespan=application_lifespan)
app.add_exception_handler(StarletteHTTPException, handle_http_error)
app.add_exception_handler(RequestValidationError, handle_validation_error)
app.add_exception_handler(OSError, handle_unexpected_error)
app.add_exception_handler(MemoryError, handle_unexpected_error)
app.add_exception_handler(Exception, handle_unexpected_error)
register_security_middleware(app)
app.mount("/static", StaticFiles(directory=ROOT / "app" / "static"), name="static")
app.mount("/logo", StaticFiles(directory=ROOT / "logo"), name="logo")


@app.get("/")
@app.get("/home")
@app.get("/projects")
@app.get("/settings", operation_id="settings_page")
@app.get("/studio/{project_id}")
@app.get("/projects/{project_id}")
@app.get("/studio")
def app_shell():
    """Serve the local app shell for every first-class client page."""
    shell = (ROOT / "app" / "static" / "index.html").read_text(encoding="utf-8")
    return HTMLResponse(shell.replace("__AUDIOSPLIT_VERSION__", APP_VERSION))


app.include_router(separation_router)
app.include_router(project_archive_router)
app.include_router(project_router)
app.include_router(transform_router)
app.include_router(diagnostic_router)
app.include_router(model_router)


# Keep this outermost so streamed request bodies are limited before FastAPI's
# multipart parser writes upload data to its temporary spool.
app = RequestBodyLimitMiddleware(app)
