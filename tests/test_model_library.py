import pytest
from fastapi.testclient import TestClient

from app import main
from app.api.routes import models as model_routes
from app.services import model_library


def test_model_catalog_reports_shared_downloaded_weights(monkeypatch, tmp_path):
    cache = tmp_path / "checkpoints"
    checkpoints = {
        model_id: [(f"https://example.test/{model_id}.th", cache / f"{model_id}.th")]
        for model_id in model_library.MODEL_ESTIMATED_BYTES
    }
    monkeypatch.setattr(model_library, "_checkpoint_paths", lambda model_id: checkpoints[model_id])

    for _, checkpoint in checkpoints["mdx"]:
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


def test_model_removal_preserves_checkpoints_shared_with_other_models(monkeypatch, tmp_path):
    shared = tmp_path / "shared.th"
    exclusive = tmp_path / "mdx.th"
    shared.write_bytes(b"shared")
    exclusive.write_bytes(b"exclusive")
    checkpoints = {
        "mdx": [("mdx", exclusive), ("shared", shared)],
        "mdx_extra": [("shared", shared)],
    }
    monkeypatch.setattr(model_library, "_checkpoint_paths", lambda model_id: checkpoints.get(model_id, []))

    result = model_library.remove_model_checkpoints("mdx")

    assert result == {"deleted": True, "modelId": "mdx", "removedFiles": 1}
    assert not exclusive.exists()
    assert shared.read_bytes() == b"shared"


def test_model_removal_rejects_an_active_download(monkeypatch, tmp_path):
    monkeypatch.setattr(model_library, "_checkpoint_paths", lambda _model_id: [("mdx", tmp_path / "mdx.th")])
    monkeypatch.setitem(model_library._active_downloads, "mdx", "download-id")

    with pytest.raises(model_library.ModelDeletionConflict) as error:
        model_library.remove_model_checkpoints("mdx")

    assert error.value.reason == "download"


def test_delete_model_api_rejects_active_separation(client, monkeypatch):
    monkeypatch.setattr(model_routes.job_registry, "has_active", lambda: True)
    monkeypatch.setattr(
        model_routes,
        "remove_model_checkpoints",
        lambda _model_id: pytest.fail("Model files must not be deleted during a separation."),
    )

    response = client.delete("/api/separation/models/mdx")

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "conflict"


def test_delete_model_api_removes_installed_model_files(client, monkeypatch, tmp_path):
    checkpoint = tmp_path / "mdx.th"
    checkpoint.write_bytes(b"checkpoint")
    monkeypatch.setattr(
        model_library,
        "_checkpoint_paths",
        lambda model_id: [("mdx", checkpoint)] if model_id == "mdx" else [],
    )

    response = client.delete("/api/separation/models/mdx")

    assert response.status_code == 200
    assert response.json()["deleted"] is True
    assert not checkpoint.exists()


def test_model_download_api_reports_progress_and_completion(monkeypatch, tmp_path, storage):
    checkpoint = tmp_path / "checkpoints" / "mdx.th"
    monkeypatch.setattr(
        model_library,
        "_checkpoint_paths",
        lambda model_id: [("https://example.test/mdx.th", checkpoint)] if model_id == "mdx" else [],
    )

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
