import pytest
from fastapi.testclient import TestClient

from app import main
from app.services import model_library


def test_model_catalog_reports_shared_downloaded_weights(monkeypatch, tmp_path):
    cache = tmp_path / "checkpoints"
    monkeypatch.setattr(model_library, "_checkpoint_cache_dir", lambda: cache)

    for _, checkpoint in model_library._checkpoint_paths("mdx"):
        checkpoint.parent.mkdir(parents=True, exist_ok=True)
        checkpoint.write_bytes(b"checkpoint")

    models = {model["id"]: model for model in model_library.list_models()}
    engines = {engine["id"]: engine for engine in model_library.list_engines()}

    assert len(models) == 6
    assert models["mdx"]["estimatedBytes"] == 700_000_000
    assert models["mdx"]["downloaded"] is True
    assert models["htdemucs"]["downloaded"] is False
    assert engines["mdx_fast"]["downloaded"] is True
    assert engines["mdx_extra"]["downloaded"] is False


def test_unknown_model_has_no_checkpoint_paths():
    with pytest.raises(ValueError, match="Unknown separation model"):
        model_library._checkpoint_paths("unknown")


def test_model_download_api_reports_progress_and_completion(monkeypatch, tmp_path, storage):
    monkeypatch.setattr(model_library, "_checkpoint_cache_dir", lambda: tmp_path / "checkpoints")

    def fake_download(_model_id, on_progress):
        on_progress(50, 1, 2)
        on_progress(100, 2, 2)

    monkeypatch.setattr(model_library, "_download_model_files", fake_download)

    with TestClient(
        main.app,
        base_url="http://127.0.0.1:8000",
        headers={"Origin": "http://127.0.0.1:8000"},
    ) as client:
        response = client.post("/api/separation/models/mdx/download")
        assert response.status_code == 202
        download_id = response.json()["id"]
        assert download_id

        status = client.get(f"/api/separation/model-downloads/{download_id}")
        assert status.status_code == 200
        assert status.json()["status"] == "complete"
        assert status.json()["progress"] == 100


def test_model_download_api_rejects_unknown_models(client):
    response = client.post("/api/separation/models/not-a-model/download")
    assert response.status_code == 404
