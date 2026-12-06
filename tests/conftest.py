import asyncio
import io
import tempfile
import wave
from pathlib import Path
from subprocess import CompletedProcess, TimeoutExpired
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app import main
from app.services import diagnostics, project_store, runtime, state
from app.api.routes import project_archives, projects as project_routes, separation as separation_routes, transforms as transform_routes
@pytest.fixture
def storage(tmp_path, monkeypatch):
    dirs = SimpleNamespace(
        library=tmp_path / "library",
        uploads=tmp_path / "uploads",
        jobs=tmp_path / "jobs",
        scratch=tmp_path / "scratch",
        logs=tmp_path / "logs",
    )
    for directory in vars(dirs).values():
        directory.mkdir()

    monkeypatch.setattr(tempfile, "tempdir", str(dirs.scratch))
    journal = diagnostics.TechnicalJournal(dirs.logs)
    monkeypatch.setattr(diagnostics, "journal", journal)
    for module in (project_archives, project_routes, project_store):
        monkeypatch.setattr(module, "LIBRARY", dirs.library)
    for module in (project_routes, separation_routes):
        monkeypatch.setattr(module, "UPLOADS", dirs.uploads)
    for module in (project_routes, separation_routes, transform_routes):
        monkeypatch.setattr(module, "JOBS", dirs.jobs)
    monkeypatch.setattr(transform_routes, "TRANSFORM_ROOT", dirs.jobs / "transforms")
    monkeypatch.setattr(runtime, "cache_operation_lock", asyncio.Lock())
    monkeypatch.setattr(separation_routes, "demucs_semaphore", asyncio.Semaphore(1))
    monkeypatch.setattr(project_routes, "project_recovery_status", {"restored": 0, "discarded": 0})

    # These containers are shared by the router modules within this test process.
    stores = (
        state.pending_stem_deliveries,
        state.separation_states, state.active_processes, state.cancelled_separations,
        transform_routes.transform_progress,
    )
    state.job_registry.clear()
    for items in stores:
        items.clear()
    yield dirs
    journal.close()
    state.job_registry.clear()
    for items in stores:
        items.clear()


@pytest.fixture
def open_client(storage):
    def open_test_client():
        origin = "http://127.0.0.1:8000"
        return TestClient(main.app, base_url=origin, headers={"Origin": origin}, follow_redirects=False, client=("127.0.0.1", 50000))

    return open_test_client


@pytest.fixture
def client(open_client):
    with open_client() as test_client:
        yield test_client


@pytest.fixture
def wav_bytes():
    output = io.BytesIO()
    with wave.open(output, "wb") as audio:
        audio.setnchannels(1)
        audio.setsampwidth(2)
        audio.setframerate(8000)
        audio.writeframes(b"\x04\x00" * 800)
    return output.getvalue()


@pytest.fixture
def fake_audio_tools(monkeypatch, storage, wav_bytes):
    """Replace only the executable boundary while keeping route validation and storage real."""
    calls = []

    def probe(command, **kwargs):
        try:
            with wave.open(command[-1], "rb") as audio:
                duration = audio.getnframes() / audio.getframerate()
        except (wave.Error, EOFError):
            return CompletedProcess(command, 1, "", "Invalid audio")
        return CompletedProcess(command, 0, str(duration), "")

    async def separate(command, request_id, source_dir, runtime_env, *, generation=None):
        calls.append(command)
        source = Path(command[-1])
        model = command[command.index("--name") + 1]
        output = storage.jobs / model / source.stem
        output.mkdir(parents=True, exist_ok=True)
        names = ("vocals", "no_vocals") if "--two-stems" in command else (
            ("vocals", "drums", "bass", "guitar", "piano", "other")
            if model == "htdemucs_6s" else ("vocals", "drums", "bass", "other")
        )
        for name in names:
            (output / f"{name}.wav").write_bytes(wav_bytes)
        return 0, "", False, False

    monkeypatch.setattr(runtime, "find_ffprobe", lambda: "ffprobe-test")
    monkeypatch.setattr(runtime, "subprocess", SimpleNamespace(run=probe, TimeoutExpired=TimeoutExpired))
    monkeypatch.setattr(separation_routes, "run_demucs_with_progress", separate)
    return calls


@pytest.fixture
def upload_audio(client, fake_audio_tools, wav_bytes):
    def upload(*, filename="song.wav", content=None, mode="simple", engine="mdx", request_id=None, language="en", device="auto"):
        return client.post(
            "/api/separate",
            files={"file": (filename, wav_bytes if content is None else content, "audio/wav")},
            data={"mode": mode, "engine": engine, "request_id": request_id or uuid4().hex, "language": language, "device": device},
        )

    return upload


@pytest.fixture
def saved_project(client, upload_audio):
    folder_response = client.post("/api/library/folders", json={"name": "Test mixes"})
    assert folder_response.status_code == 200
    folder = folder_response.json()
    separated = upload_audio()
    assert separated.status_code == 200, separated.text
    job = separated.json()
    # Fetch every stem as Studio does, so an active delivery does not mask cache tests.
    for url in job["stems"].values():
        assert client.get(url).status_code == 200
    response = client.post(
        f"/api/library/folders/{folder['id']}/projects",
        json={"jobId": job["jobId"], "name": "Test song", "sourceName": "song.wav", "mode": "simple", "engine": "mdx"},
    )
    assert response.status_code == 200, response.text
    return response.json()
