from fastapi import APIRouter

from ...services.model_library import list_engines, list_models

router = APIRouter()


@router.get("/api/separation/models")
def get_model_inventory():
    return {"models": list_models(), "engines": list_engines()}
