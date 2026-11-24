import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from uuid import uuid4

import pytest

from app.services import runtime, state
from app.api.routes import separation as separation_routes


@pytest.mark.parametrize(("upload", "expected"), [
    ({"filename": "notes.txt"}, 415),
    ({"content": b"not a WAV file"}, 415),
    ({"content": b""}, 415),
    ({"mode": "unknown"}, 400),
    ({"engine": "unknown"}, 400),
    ({"request_id": "invalid"}, 400),
])
def test_invalid_audio_import_leaves_no_staged_files(upload_audio, storage, fake_audio_tools, upload, expected):
    response = upload_audio(**upload)
    assert response.status_code == expected
    assert list(storage.uploads.iterdir()) == []
    assert list(storage.jobs.iterdir()) == []
    assert fake_audio_tools == []
    assert state.job_sources == {}
    assert state.job_stems == {}


@pytest.mark.parametrize(("module", "limit", "value"), [
    (separation_routes, "MAX_UPLOAD_BYTES", 128),
    (runtime, "MAX_AUDIO_DURATION_SECONDS", 0.05),
    (separation_routes, "MAX_DECODED_STEM_BYTES", 1024),
])
def test_import_limits_reject_audio_without_leaving_files(upload_audio, storage, monkeypatch, module, limit, value):
    monkeypatch.setattr(module, limit, value)
    assert upload_audio().status_code == 413
    assert list(storage.uploads.iterdir()) == []
    assert list(storage.jobs.iterdir()) == []


@pytest.mark.parametrize(("mode", "names"), [
    ("simple", {"vocals", "accompaniment"}),
    ("detailed", {"vocals", "drums", "bass", "other"}),
])
def test_separation_serves_wav_stems_and_reuses_cache(client, upload_audio, wav_bytes, fake_audio_tools, mode, names):
    request_id = uuid4().hex
    initial = client.get(f"/api/separations/{request_id}").json()
    assert initial == {"status": "uploading", "progress": 0}
    first = upload_audio(mode=mode, engine="fast", request_id=request_id)
    assert first.status_code == 200, first.text
    job = first.json()
    assert set(job["stems"]) == names
    assert job["duration"] == pytest.approx(0.1)
    assert job["cacheHit"] is False
    assert client.get(f"/api/separations/{request_id}").json()["progress"] == 100
    assert client.get(f"/api/separations/{request_id}").json()["status"] == "completed"
    for url in job["stems"].values():
        audio = client.get(url)
        assert audio.headers["content-type"].startswith("audio/wav")
        assert audio.content == wav_bytes
    assert client.get(f"/api/jobs/{job['jobId']}/unknown").status_code == 404
    repeat = upload_audio(mode=mode, engine="mdx").json()
    assert repeat["cacheHit"] is True
    assert state.job_stems[job["jobId"]] == state.job_stems[repeat["jobId"]]
    assert len(fake_audio_tools) == 1
    assert fake_audio_tools[0][fake_audio_tools[0].index("--name") + 1] == "mdx"
    assert client.post(f"/api/separations/{request_id}/cancel").status_code == 409


def test_cache_lease_and_clear_preserve_saved_project(client, upload_audio, saved_project, storage, wav_bytes):
    original = storage.library / saved_project["folderId"] / "projects" / saved_project["id"] / "source.wav"
    response = upload_audio(mode="detailed")
    assert response.status_code == 200
    active_job = response.json()
    assert client.delete("/api/cache").status_code == 409
    assert state.job_sources[active_job["jobId"]].is_file()
    for url in active_job["stems"].values():
        assert client.get(url).content == wav_bytes
    cleared = client.delete("/api/cache")
    assert cleared.status_code == 200 and cleared.json()["cleared"] is True
    assert list(storage.jobs.iterdir()) == []
    assert list(storage.uploads.iterdir()) == []
    assert state.job_sources == state.job_stems == state.pending_stem_deliveries == {}
    assert original.read_bytes() == wav_bytes
    endpoint = f"/api/library/projects/{saved_project['id']}"
    assert client.get(endpoint).json()["name"] == saved_project["name"]
    assert client.get(endpoint + "/vocals").content == wav_bytes


def test_cache_clear_leaves_unknown_files_and_directories_untouched(
    client, upload_audio, saved_project, storage, wav_bytes,
):
    original = storage.library / saved_project["folderId"] / "projects" / saved_project["id"] / "source.wav"
    separated = upload_audio(mode="detailed").json()
    for url in separated["stems"].values():
        client.get(url)
    unknown_job_directory = storage.jobs / "keep-this-directory"
    unknown_job_directory.mkdir()
    unknown_job = unknown_job_directory / "user-note.txt"
    unknown_job.write_text("preserve", encoding="utf-8")
    unknown_upload_directory = storage.uploads / "not-a-generated-id"
    unknown_upload_directory.mkdir()
    unknown_upload = unknown_upload_directory / "user-note.txt"
    unknown_upload.write_text("preserve", encoding="utf-8")
    loose_file = storage.jobs / "keep-this-file.txt"
    loose_file.write_text("preserve", encoding="utf-8")

    response = client.delete("/api/cache")

    assert response.status_code == 200
    assert unknown_job.read_text(encoding="utf-8") == "preserve"
    assert unknown_upload.read_text(encoding="utf-8") == "preserve"
    assert loose_file.read_text(encoding="utf-8") == "preserve"
    assert original.read_bytes() == wav_bytes
    assert not any(path.name in separation_routes.JOB_CACHE_DIRECTORIES for path in storage.jobs.iterdir())


def test_cache_clear_never_follows_symlinked_upload_directories(
    client, storage, tmp_path,
):
    outside = tmp_path / "outside-audio"
    outside.mkdir()
    original = outside / "keep.wav"
    original.write_bytes(b"original audio")
    redirected_upload = storage.uploads / uuid4().hex
    try:
        redirected_upload.symlink_to(outside, target_is_directory=True)
    except (OSError, NotImplementedError) as exc:
        pytest.skip(f"Creating a Windows directory symlink is unavailable: {exc}")

    response = client.delete("/api/cache")

    assert response.status_code == 200
    assert redirected_upload.is_symlink()
    assert original.read_bytes() == b"original audio"


def test_cancel_before_upload_keeps_existing_separation(client, upload_audio, storage, wav_bytes):
    previous = upload_audio().json()
    request_id = uuid4().hex
    status_url = f"/api/separations/{request_id}"
    assert client.post(status_url + "/cancel").json() == {"accepted": True}
    assert client.get(status_url).json()["status"] == "canceling"
    assert upload_audio(request_id=request_id).status_code == 409
    assert client.get(status_url).json()["status"] == "cancelled"
    assert client.get(previous["stems"]["vocals"]).content == wav_bytes
    assert len(list(storage.uploads.iterdir())) == 1


def test_cancel_during_demucs_cleans_only_partial_output(
    client, upload_audio, storage, wav_bytes, monkeypatch,
):
    previous = upload_audio().json()
    request_id = uuid4().hex
    endpoint = f"/api/separations/{request_id}"

    class RunningProcess:
        returncode = None

        def __init__(self):
            self.deadline = time.monotonic() + 7
            self.killed = False

        def poll(self):
            if self.returncode is None and time.monotonic() >= self.deadline:
                self.returncode = 1
            return self.returncode

        def kill(self):
            self.killed = True
            self.returncode = 1

        def wait(self, timeout=None):
            return self.returncode

    process = RunningProcess()

    def launch(command, stdout, **kwargs):
        stdout.write(b"Selected model is a bag of 1 models\nSeparating track song.wav\n17%\n")
        stdout.flush()
        model = command[command.index("--name") + 1]
        partial = storage.jobs / model / Path(command[-1]).stem
        partial.mkdir(parents=True)
        (partial / "vocals.wav").write_bytes(b"partial")
        return process

    monkeypatch.setattr(runtime.subprocess, "STDOUT", -2, raising=False)
    monkeypatch.setattr(runtime.subprocess, "Popen", launch, raising=False)
    monkeypatch.setattr(separation_routes, "run_demucs_with_progress", runtime.run_demucs_with_progress)
    with ThreadPoolExecutor(max_workers=1) as pool:
        request = pool.submit(upload_audio, mode="detailed", request_id=request_id)
        try:
            deadline = time.monotonic() + 5
            while client.get(endpoint).json()["status"] != "running":
                assert not request.done()
                assert time.monotonic() < deadline, "Demucs did not enter the running state"
                time.sleep(0.02)
            assert client.get(endpoint).json()["progress"] == 17
            assert client.post(endpoint + "/cancel").status_code == 200
            response = request.result(timeout=5)
        finally:
            if not request.done() and process.poll() is None:
                process.kill()
    assert process.killed and response.status_code == 409
    assert client.get(endpoint).json()["status"] == "cancelled"
    assert request_id not in state.active_processes
    assert client.get(previous["stems"]["vocals"]).content == wav_bytes
    assert len(list(storage.uploads.iterdir())) == 1
    assert {file.read_bytes() for file in storage.jobs.rglob("*.wav")} == {wav_bytes}


def test_incomplete_model_output_is_rejected_and_removed(client, upload_audio, storage, monkeypatch, wav_bytes):
    request_id = uuid4().hex

    async def incomplete_demucs(command, *args):
        model = command[command.index("--name") + 1]
        output = storage.jobs / model / Path(command[-1]).stem
        output.mkdir(parents=True)
        (output / "vocals.wav").write_bytes(wav_bytes)
        (output / "no_vocals.wav").touch()
        return 0, "", False, False

    monkeypatch.setattr(separation_routes, "run_demucs_with_progress", incomplete_demucs)
    assert upload_audio(request_id=request_id).status_code == 500
    assert client.get(f"/api/separations/{request_id}").json()["status"] == "failed"
    assert not list(storage.jobs.rglob("*.wav"))
    assert not list(storage.uploads.iterdir())


def test_empty_cached_stem_is_regenerated(client, upload_audio, fake_audio_tools, wav_bytes):
    original = upload_audio().json()
    cached_stem = state.job_stems[original["jobId"]] / "vocals.wav"
    cached_stem.write_bytes(b"")
    assert client.get(original["stems"]["vocals"]).status_code == 404
    regenerated = upload_audio()
    assert regenerated.status_code == 200 and regenerated.json()["cacheHit"] is False
    assert client.get(regenerated.json()["stems"]["vocals"]).content == wav_bytes
    assert len(fake_audio_tools) == 2


def test_refinement_runs_again_from_the_saved_original(client, saved_project, fake_audio_tools, wav_bytes):
    request_id = uuid4().hex
    response = client.post("/api/separations/refine", json={"projectId": saved_project["id"], "requestId": request_id})
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["cacheHit"] is False
    assert set(result["stems"]) == {"vocals", "accompaniment"}
    command = fake_audio_tools[-1]
    assert command[command.index("--name") + 1] == "htdemucs_ft"
    assert command[command.index("--overlap") + 1] == "0.35"
    assert client.get(result["stems"]["vocals"]).content == wav_bytes
    assert client.get(f"/api/library/projects/{saved_project['id']}").json()["engine"] == "mdx"
    assert client.post("/api/separations/refine", json={"jobId": uuid4().hex}).status_code == 404
