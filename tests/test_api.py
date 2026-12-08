from pathlib import Path

import pytest

from app.api.middleware import request_body
from app.version import APP_VERSION


def test_frontend_assets_do_not_use_independent_versioned_urls():
    static_root = Path(__file__).resolve().parents[1] / "app" / "static"
    versioned_assets = [
        path.relative_to(static_root).as_posix()
        for path in static_root.rglob("*")
        if path.suffix in {".css", ".html", ".js"} and "?v=" in path.read_text(encoding="utf-8")
    ]
    assert versioned_assets == []


def test_home_static_assets_and_documented_routes(client):
    home = client.get("/")
    assert home.status_code == 200
    assert "AudioSplit Studio" in home.text
    assert 'id="accountButton"' not in home.text
    assert 'id="accountPage"' not in home.text
    assert client.get("/account").status_code == 404
    assert client.get("/settings").status_code == 200
    assert client.get("/static/app.js").is_success
    assert client.get("/static/app.js").headers["cache-control"] == "no-cache"
    assert client.get("/logo/audiosplit-logo.png").headers["cache-control"] == "no-cache"
    for fragment in ("curve-reset-modal.html", "spatial-modal.html", "refine-modal.html"):
        assert client.get(f"/static/components/{fragment}").is_success
    assert home.headers["x-content-type-options"] == "nosniff"
    assert home.headers["x-frame-options"] == "DENY"

    schema = client.get("/openapi.json").json()
    assert schema["info"]["title"] == "AudioSplit Studio"
    assert schema["info"]["version"] == APP_VERSION
    assert f'<meta name="audiosplit-version" content="{APP_VERSION}">' in home.text
    for path, method in [
        ("/api/separate", "post"), ("/api/separation/engines", "get"), ("/api/separation/models", "get"), ("/api/separations/refine", "post"),
        ("/api/separations/{request_id}/cancel", "post"), ("/api/cache", "delete"),
        ("/api/library/projects/{project_id}", "put"), ("/api/transforms", "post"),
    ]:
        assert method in schema["paths"][path]
    assert client.get("/api/library").json()["folders"] == []


def test_model_inventory_exposes_engine_and_download_catalogs(client):
    inventory = client.get("/api/separation/models")
    assert inventory.status_code == 200
    payload = inventory.json()
    assert {model["id"] for model in payload["models"]} == {
        "mdx", "mdx_extra", "htdemucs", "htdemucs_ft", "hdemucs_mmi", "htdemucs_6s",
    }
    assert {engine["id"] for engine in payload["engines"]} >= {"mdx", "mdx_fast", "htdemucs_ft"}
    assert all(model["estimatedBytes"] > 0 for model in payload["models"])


@pytest.mark.parametrize("origin", ["", "http://localhost:8000", "http://127.0.0.1:8001"])
def test_wrong_or_missing_local_origin_does_not_clear_cache(client, storage, origin):
    cached = storage.jobs / "keep.wav"
    cached.write_bytes(b"sample")
    response = client.delete("/api/cache", headers={"Origin": origin})
    assert response.status_code == 403
    assert cached.read_bytes() == b"sample"


def test_request_size_limit_for_declared_and_streamed_bodies(client, storage, monkeypatch):
    monkeypatch.setattr(request_body, "MAX_LIBRARY_BODY_BYTES", 40)
    endpoint = "/api/library/folders"
    assert client.post(endpoint, json={"name": "a" * 80}).status_code == 413

    chunks = iter([b'{"name":"', b"a" * 45, b'"}'])
    assert client.post(endpoint, content=chunks, headers={"Content-Type": "application/json"}).status_code == 413
    assert list(storage.library.iterdir()) == []


def test_missing_upload_is_rejected_without_creating_files(client, storage):
    assert client.post("/api/separate", data={"mode": "simple"}).status_code == 422
    assert list(storage.uploads.iterdir()) == []
    assert list(storage.jobs.iterdir()) == []
