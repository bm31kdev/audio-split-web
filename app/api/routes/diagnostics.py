from typing import Literal

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, Field

from ...services import diagnostics
from ...errors import ErrorCode, StudioError

router = APIRouter(prefix="/api/diagnostics")


def require_local_request(request: Request) -> None:
    host = request.headers.get("host", "").lower()
    origin = request.headers.get("origin", "").lower()
    if (
        request.client is None or request.client.host not in {"127.0.0.1", "::1"}
        or request.url.hostname not in {"127.0.0.1", "localhost"}
        or request.headers.get("x-audiosplit-diagnostics") != "1"
        or (origin and origin != f"http://{host}")
        or request.headers.get("sec-fetch-site") not in {None, "same-origin"}
    ):
        raise StudioError(ErrorCode.FORBIDDEN)


@router.get("")
def read_diagnostics(request: Request, redact: bool = True):
    require_local_request(request)
    return JSONResponse({"text": diagnostics.journal.recent(redact=redact)}, headers={"Cache-Control": "no-store"})


class BrowserFailure(BaseModel):
    operation: Literal["analysis", "export", "playback", "project", "refinement", "separation", "spatial", "startup", "transform", "interface"]
    code: ErrorCode
    detail: str = Field(min_length=1, max_length=12_000)


@router.post("/browser", status_code=204)
def record_browser_failure(request: Request, failure: BrowserFailure):
    require_local_request(request)
    if diagnostics.journal.record(failure.code.value, f"browser {failure.operation}", failure.detail) is None:
        raise StudioError(ErrorCode.DISK, technical="The local diagnostic log could not be written.")
    return Response(status_code=204)
