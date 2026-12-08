from fastapi import APIRouter, HTTPException
from starlette.responses import JSONResponse

from ...errors import ErrorCode, with_message
from ...services.model_library import (
    ModelDeletionConflict,
    get_model_download,
    list_engines,
    list_models,
    remove_model_checkpoints,
    start_model_download,
)
from ...services.runtime import serialized_cache_operation
from ...services.state import job_registry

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


@router.delete("/api/separation/models/{model_id}")
@serialized_cache_operation
async def delete_model(model_id: str, lang: str = "fr"):
    if job_registry.has_active():
        raise with_message(
            ErrorCode.CONFLICT,
            lang,
            "Attendez la fin de la séparation avant de supprimer un modèle.",
            "Wait for the separation to finish before deleting a model.",
        )
    try:
        return remove_model_checkpoints(model_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail="Unknown model.") from exc
    except ModelDeletionConflict as exc:
        message = (
            (
                "Attendez la fin du téléchargement avant de supprimer ce modèle.",
                "Wait for the download to finish before deleting this model.",
            )
            if exc.reason == "download"
            else (
                "Les fichiers de ce modèle sont partagés avec d’autres modèles. Supprimez d’abord ces modèles.",
                "This model shares files with other models. Delete those models first.",
            )
        )
        raise with_message(ErrorCode.CONFLICT, lang, *message) from exc


@router.get("/api/separation/model-downloads/{download_id}")
def get_model_download_status(download_id: str):
    download = get_model_download(download_id)
    if not download:
        raise HTTPException(status_code=404, detail="Model download was not found.")
    return download
