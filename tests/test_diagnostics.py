from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app import main
from app.services import diagnostics
from app.api.routes import separation as separation_routes

DIAGNOSTIC_HEADERS = {"X-AudioSplit-Diagnostics": "1"}
PERSONAL_PATH = r"C:\Users\test-person\Desktop\private mix\track.wav"


@pytest.mark.parametrize(("failure", "status", "code", "french", "english"), [
    ("RuntimeError: DefaultCPUAllocator: not enough memory", 507, "memory", "mémoire vive", "available RAM"),
    ("torch.OutOfMemoryError: CUDA out of memory", 500, "gpu", "carte graphique", "GPU"),
    ("UnpicklingError: invalid checkpoint", 500, "model", "modèle de séparation", "separation model"),
    ("urllib.error.URLError: [Errno 11001] getaddrinfo failed", 502, "download", "téléchargement", "download"),
    ("RuntimeError: Invalid data found when processing input", 415, "file", "illisible", "unreadable"),
    ("OSError: [WinError 112] There is not enough space on the disk", 507, "disk", "stockage local", "Local storage"),
    ("ImportError: TorchCodec is required for load_with_torchcodec", 503, "engine", "outil audio local", "local audio tool"),
])
def test_demucs_failure_classification_reaches_the_client_and_journal(
    client, upload_audio, storage, monkeypatch, failure, status, code, french, english,
):
    async def fail(*args, generation=None):
        return 1, f"Separating track {PERSONAL_PATH}\n{failure}", False, False

    monkeypatch.setattr(separation_routes, "run_demucs_with_progress", fail)
    references = []
    for language, phrase in (("fr", french), ("en", english)):
        request_id = uuid4().hex
        response = upload_audio(request_id=request_id, language=language)
        assert response.status_code == status
        body = response.json()
        assert body["error"]["code"] == code
        assert phrase in body["detail"]
        assert "test-person" not in response.text
        references.append(body["error"]["reference"])
        progress = client.get(f"/api/separations/{request_id}").json()
        assert progress["status"] == "failed"
        assert progress["error"] == code

    assert not list(storage.uploads.iterdir())
    assert not list(storage.jobs.iterdir())
    masked_log = client.get("/api/diagnostics", headers=DIAGNOSTIC_HEADERS).json()["text"]
    raw_log = client.get("/api/diagnostics?redact=false", headers=DIAGNOSTIC_HEADERS).json()["text"]
    assert "test-person" not in masked_log and "private mix" not in masked_log
    assert all(reference in masked_log for reference in references)
    assert failure in masked_log and PERSONAL_PATH in raw_log


@pytest.mark.parametrize(("failure", "language", "code", "status", "action"), [
    ("RuntimeError: CUDA error: driver failure", "fr", "gpu", 500, "choisissez le CPU"),
    ("RuntimeError: CUDA error: driver failure", "en", "gpu", 500, "Choose CPU"),
    ("urllib.error.URLError: Failed to download model", "fr", "download", 502, "pare-feu ou du proxy"),
    ("urllib.error.URLError: Failed to download model", "en", "download", 502, "firewall or proxy"),
])
def test_gpu_and_model_download_errors_suggest_next_steps(
    client, upload_audio, monkeypatch, failure, language, code, status, action,
):
    async def fail(*args, generation=None):
        return 1, failure, False, False

    monkeypatch.setattr(separation_routes, "run_demucs_with_progress", fail)
    response = upload_audio(language=language)

    assert response.status_code == status
    assert response.json()["error"]["code"] == code
    assert action in response.json()["detail"]


def test_log_access_requires_local_same_origin_request(client):
    for headers in (
        {},
        {**DIAGNOSTIC_HEADERS, "Origin": "http://localhost:8001"},
        {**DIAGNOSTIC_HEADERS, "Sec-Fetch-Site": "cross-site"},
        {**DIAGNOSTIC_HEADERS, "Host": "example.test"},
    ):
        assert client.get("/api/diagnostics?redact=false", headers=headers).status_code == 403

    remote = TestClient(main.app, base_url="http://127.0.0.1:8000", client=("192.0.2.1", 50000))
    with remote:
        assert remote.get("/api/diagnostics", headers=DIAGNOSTIC_HEADERS).status_code == 403


def test_browser_logs_are_local_and_survive_cache_deletion(client, storage):
    invalid = client.post("/api/diagnostics/browser", json={"operation": "export", "code": "memory", "detail": PERSONAL_PATH})
    assert invalid.status_code == 403
    assert not diagnostics.journal.path.exists()
    result = client.post("/api/diagnostics/browser", headers=DIAGNOSTIC_HEADERS, json={
        "operation": "export", "code": "memory", "detail": f"Allocation failed in \"{PERSONAL_PATH}\"",
    })
    assert result.status_code == 204
    assert diagnostics.journal.path.is_relative_to(storage.logs)
    result = client.get("/api/diagnostics", headers=DIAGNOSTIC_HEADERS)
    assert result.headers["Cache-Control"] == "no-store"
    text = result.json()["text"]
    assert 'memory · browser export' in text
    assert '[path]' in text and 'test-person' not in text
    assert client.delete("/api/cache").is_success
    assert client.get("/api/diagnostics", headers=DIAGNOSTIC_HEADERS).json()["text"] == text


def test_bad_request_payload_never_appears_in_log(client):
    response = client.post("/api/transforms", json=[PERSONAL_PATH], headers={"Accept-Language": "en"})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "invalid_request"
    assert "Some fields" in response.json()["detail"]
    assert "test-person" not in diagnostics.journal.recent(redact=False)


def test_error_is_still_reported_if_log_cannot_be_written(client, storage, upload_audio, monkeypatch):
    blocked_directory = storage.logs / "not-a-directory"
    blocked_directory.write_text("keep this file", encoding="utf-8")
    monkeypatch.setattr(diagnostics, "journal", diagnostics.TechnicalJournal(blocked_directory))
    response = upload_audio(filename="unsupported.txt", language="fr")
    assert response.status_code == 415
    assert response.json()["error"] == {"code": "file"}
    assert "Format non pris en charge" in response.json()["detail"]
    assert blocked_directory.read_text(encoding="utf-8") == "keep this file"


@pytest.mark.parametrize("path", [
    PERSONAL_PATH,
    "C:/Users/test-person/Desktop/private mix/track.wav",
    r"\\server\share\test-person\private mix\track.wav",
    "//server/share/test-person/private mix/track.wav",
    "file:///C:/Users/test-person/private%20mix/track.wav",
    "/home/test-person/private mix/track.wav",
    "/Users/test-person/private mix/track.wav",
])
def test_redaction_masks_quoted_and_unquoted_paths(path):
    text = f'File "{path}", line 10\nFailed to open: {path}\nHTTPError 403 https://example.test/models/weights.bin'
    masked = diagnostics.mask_paths(text)
    assert 'File "[path]", line 10' in masked
    assert 'Failed to open: [path]' in masked
    assert 'test-person' not in masked
    assert 'https://example.test/models/weights.bin' in masked


def test_journal_rotates_and_omits_oversize_lines(tmp_path):
    journal = diagnostics.TechnicalJournal(tmp_path, max_bytes=256)
    try:
        for index in range(20):
            journal.record("test", "test", f"Diagnostic {index}: " + "a" * 65)
        assert len(list(tmp_path.glob("diagnostics.log*"))) == 3
        assert "Diagnostic 19" in journal.recent()
        journal.record("test", "test", f"{PERSONAL_PATH} {'private part ' * 3000}")
        assert "long line omitted" in journal.recent()
        assert "private part" not in journal.recent()
    finally:
        journal.close()
