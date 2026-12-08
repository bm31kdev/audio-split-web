from __future__ import annotations

import errno
import re
import traceback
from enum import StrEnum

from fastapi import HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from .services import diagnostics


class ErrorCode(StrEnum):
    MEMORY = "memory"
    GPU = "gpu"
    MODEL = "model"
    DOWNLOAD = "download"
    FILE = "file"
    DISK = "disk"
    ENGINE = "engine"
    NETWORK = "network"
    INVALID_REQUEST = "invalid_request"
    NOT_FOUND = "not_found"
    FORBIDDEN = "forbidden"
    CONFLICT = "conflict"
    CANCELLED = "cancelled"
    TIMEOUT = "timeout"
    UNEXPECTED = "unexpected"


MESSAGES = {
    ErrorCode.MEMORY: ("La mémoire vive disponible est insuffisante. Fermez les applications gourmandes ou utilisez un morceau plus court.", "There is not enough available RAM. Close memory-heavy applications or use a shorter track."),
    ErrorCode.GPU: ("Le moteur audio signale un problème de carte graphique, de mémoire vidéo ou de pilote. Dans Paramètres, choisissez le CPU sous Périphérique de calcul, puis réessayez. Vérifiez aussi le pilote graphique.", "The audio engine reported a GPU, video memory, or driver problem. Choose CPU under Compute Device in Settings, then retry. Also check the graphics driver."),
    ErrorCode.MODEL: ("Le modèle de séparation n’a pas pu être chargé ou n’a pas produit toutes les pistes. Essayez un autre modèle dans Paramètres.", "The separation model could not load or produce all the tracks. Try another model in Settings."),
    ErrorCode.DOWNLOAD: ("Le téléchargement du modèle a échoué. Vérifiez votre connexion Internet et les règles du pare-feu ou du proxy, puis réessayez. Si l’échec persiste, consultez les journaux techniques dans Paramètres.", "The model download failed. Check your internet connection and firewall or proxy rules, then retry. If it still fails, open Technical logs in Settings."),
    ErrorCode.FILE: ("Le fichier est illisible ou son format n’est pas pris en charge. Vérifiez-le et réessayez.", "The file is unreadable or its format is unsupported. Check it and try again."),
    ErrorCode.DISK: ("Le stockage local est plein ou inaccessible. Vérifiez l’espace disque et les droits d’accès, puis réessayez.", "Local storage is full or inaccessible. Check disk space and permissions, then try again."),
    ErrorCode.ENGINE: ("Un outil audio local est indisponible ou incompatible. Relancez install-and-run.ps1 pour vérifier l’installation.", "A local audio tool is unavailable or incompatible. Run install-and-run.ps1 to check the installation."),
    ErrorCode.NETWORK: ("La connexion au serveur local a été interrompue. Vérifiez qu’AudioSplit Studio est lancé, puis réessayez.", "The connection to the local server was interrupted. Make sure AudioSplit Studio is running, then try again."),
    ErrorCode.INVALID_REQUEST: ("Certains champs ou réglages sont invalides. Vérifiez-les et réessayez.", "Some fields or settings are invalid. Check them and try again."),
    ErrorCode.NOT_FOUND: ("Cet élément est introuvable. Actualisez la page ou rouvrez le projet.", "This item could not be found. Refresh the page or reopen the project."),
    ErrorCode.FORBIDDEN: ("Cette action doit être lancée depuis l’instance locale d’AudioSplit Studio.", "This action must be started from the local AudioSplit Studio instance."),
    ErrorCode.CONFLICT: ("Cette action ne peut pas être effectuée dans l’état actuel. Vérifiez la confirmation ou réessayez après l’opération en cours.", "This action cannot run in the current state. Check the confirmation or wait for the current operation to finish."),
    ErrorCode.CANCELLED: ("Opération annulée.", "Operation cancelled."),
    ErrorCode.TIMEOUT: ("L’opération a dépassé le délai autorisé. Réessayez avec un morceau plus court.", "The operation timed out. Try again with a shorter track."),
    ErrorCode.UNEXPECTED: ("Une erreur inattendue est survenue. Consultez les journaux techniques dans Paramètres.", "An unexpected error occurred. Open Technical logs in Settings for details."),
}

STATUS_BY_CODE = {
    ErrorCode.MEMORY: 507, ErrorCode.FILE: 415, ErrorCode.DISK: 507, ErrorCode.ENGINE: 503,
    ErrorCode.DOWNLOAD: 502, ErrorCode.INVALID_REQUEST: 400, ErrorCode.NOT_FOUND: 404,
    ErrorCode.FORBIDDEN: 403, ErrorCode.CONFLICT: 409, ErrorCode.CANCELLED: 409, ErrorCode.TIMEOUT: 504,
}
CODE_BY_STATUS = {
    400: ErrorCode.INVALID_REQUEST, 403: ErrorCode.FORBIDDEN, 404: ErrorCode.NOT_FOUND,
    405: ErrorCode.INVALID_REQUEST, 409: ErrorCode.CONFLICT, 413: ErrorCode.FILE,
    415: ErrorCode.FILE, 422: ErrorCode.INVALID_REQUEST, 503: ErrorCode.ENGINE,
    504: ErrorCode.TIMEOUT, 507: ErrorCode.DISK,
}


class StudioError(HTTPException):
    def __init__(self, code: ErrorCode, *, status: int | None = None, messages: tuple[str, str] | None = None,
                 language: str | None = None, technical: str = "", headers: dict | None = None):
        self.code = code
        self.messages = messages or MESSAGES[code]
        self.language = language
        self.technical = technical
        super().__init__(status or STATUS_BY_CODE.get(code, 500), self.messages[1], headers)


def with_message(code: ErrorCode, language: str, french: str, english: str, *, status: int | None = None) -> StudioError:
    return StudioError(code, status=status, language=language, messages=(french, english))


def is_cuda_out_of_memory(output: str) -> bool:
    """Detect CUDA allocation failures in a Demucs/PyTorch process log."""
    text = "\n".join(
        line for line in output.lower().splitlines()
        if not line.lstrip().startswith(("downloading:", "separating track"))
    )
    return bool(re.search(
        r"(?:cuda|cudnn|cublas).{0,100}(?:out of memory|outofmemoryerror|allocation failed)"
        r"|(?:out of memory|outofmemoryerror).{0,100}(?:cuda|gpu)",
        text,
    ))


def classify_tool_failure(output: str, fallback: ErrorCode) -> ErrorCode:
    """Classify an audio tool's output without using the exit code as a guess."""
    # Treat the final failure as evidence. Progress and downloaded paths can
    # contain terms such as 'cuda', 'model' and 'download' by coincidence.
    text = "\n".join(line for line in output.lower().splitlines()
                     if not line.lstrip().startswith(("downloading:", "separating track")))
    if re.search(r"no space left|disk (?:is )?full|disk quota exceeded|not enough space on (?:the )?disk|winerror (?:39|112)\b", text):
        return ErrorCode.DISK
    if re.search(r"cuda (?:error|out of memory|driver|initialization)|cudnn_status|cublas_status|no nvidia driver|not compiled with cuda|cuda-capable device|hip out of memory|mps backend out of memory|failed to initialize nvml", text):
        return ErrorCode.GPU
    if re.search(r"out of memory|not enough memory|cannot allocate memory|failed to allocate|defaultcpuallocator|\bmemoryerror\b|std::bad_alloc|winerror 1455\b", text):
        return ErrorCode.MEMORY
    if re.search(r"urlerror|httperror|http error [45]\d\d|certificate_verify_failed|connection (?:refused|reset|timed out|aborted)|getaddrinfo failed|temporary failure in name resolution|network is unreachable|name or service not known|remote end closed|incomplete read|failed to download|invalid hash value|winerror 100(?:60|61)\b", text):
        return ErrorCode.DOWNLOAD if fallback == ErrorCode.MODEL else ErrorCode.NETWORK
    if re.search(r"no module named|couldn.t find appropriate backend|ffmpeg.*not found|torchcodec.*required|diffq is not installed|dll load failed|no such filter", text):
        return ErrorCode.ENGINE
    if re.search(r"permission denied|access is denied|read-only file system|winerror 5\b", text):
        return ErrorCode.DISK
    if re.search(r"invalid data found|invalid input file|error opening input|error decoding|audio file.*(?:unreadable|cannot be read)|failed to (?:decode|load) audio|could not load (?:file|audio)|unknown audio format", text):
        return ErrorCode.FILE
    return fallback


def classify_exception(exc: Exception, fallback: ErrorCode = ErrorCode.UNEXPECTED) -> ErrorCode:
    if isinstance(exc, StudioError):
        return exc.code
    if isinstance(exc, MemoryError) or isinstance(exc, OSError) and (exc.errno == errno.ENOMEM or getattr(exc, "winerror", None) in {8, 14, 1455}):
        return ErrorCode.MEMORY
    if isinstance(exc, TimeoutError):
        return ErrorCode.TIMEOUT
    if isinstance(exc, OSError):
        return ErrorCode.DISK
    return fallback


def error_response(request: Request, error: StudioError, cause: Exception | None = None, *, log: bool = True) -> JSONResponse:
    language = error.language or request.query_params.get("lang") or request.headers.get("accept-language", "fr")
    message = error.messages[int(language.lower().startswith("en"))]
    status = error.status_code
    info = {"code": error.code.value}
    if log and error.code not in {ErrorCode.CANCELLED, ErrorCode.FORBIDDEN}:
        operation = (getattr(request.scope.get("route"), "path", None) or "request").lstrip("/")
        technical = error.technical or error.messages[1]
        if cause is not None:
            technical += "\n" + "".join(traceback.format_exception(cause))
        reference = diagnostics.journal.record(error.code.value, f"{request.method} {operation} ({status})", technical)
        if reference:
            info["reference"] = reference
    headers = {**(error.headers or {}), "Cache-Control": "no-store"}
    return JSONResponse({"detail": message, "error": info}, status_code=status, headers=headers)


async def handle_http_error(request: Request, exc: StarletteHTTPException) -> JSONResponse:
    if isinstance(exc, StudioError):
        return error_response(request, exc, exc.__cause__)
    status = exc.status_code
    code = CODE_BY_STATUS.get(status, ErrorCode.UNEXPECTED if status >= 500 else ErrorCode.INVALID_REQUEST)
    # Legacy validation text is useful in the local journal. Only curated
    # bilingual messages are sent to the browser, avoiding stray paths.
    messages = None
    if status == 413:
        messages = ("Le fichier ou les réglages dépassent la taille autorisée.", "The file or settings exceed the size limit.")
    error = StudioError(code, status=status, messages=messages, technical=str(exc.detail), headers=exc.headers)
    return error_response(request, error, exc.__cause__, log=status != 404 or request.method != "GET")


async def handle_validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
    # Validation objects can include a complete copy of the submitted payload.
    technical = ", ".join(str(item["type"]) for item in exc.errors())
    return error_response(request, StudioError(ErrorCode.INVALID_REQUEST, status=422, technical=technical))


async def handle_unexpected_error(request: Request, exc: Exception) -> JSONResponse:
    return error_response(request, StudioError(classify_exception(exc)), exc)
