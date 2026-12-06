from __future__ import annotations

from fastapi import FastAPI

from ...errors import ErrorCode, StudioError, error_response

def register_security_middleware(app: FastAPI) -> None:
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
        if request.url.path == "/" or request.url.path.startswith(("/static/", "/logo/")):
            response.headers.setdefault("Cache-Control", "no-cache")
        return response
