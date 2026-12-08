from fastapi import APIRouter, HTTPException
from starlette.responses import JSONResponse

from ...services.model_library import (
    get_model_download,
    list_engines,
    list_models,
    start_model_download,
)

router = APIRouter()


@router.get("/api/separation/models")
def get_model_inventory():
    return {"models": list_models(), "engines": list_engines()}


@router.post("/api/separation/models/{model_id}/download")
async def download_model(model_id: str):
    try:
        download = start_model_download(model_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail="Unknown model.") from exc
    status_code = 202 if download["status"] == "downloading" else 200
    return JSONResponse(download, status_code=status_code)


@router.get("/api/separation/model-downloads/{download_id}")
def get_model_download_status(download_id: str):
    download = get_model_download(download_id)
    if not download:
        raise HTTPException(status_code=404, detail="Model download was not found.")
    return download
