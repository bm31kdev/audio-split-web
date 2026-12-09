import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from uuid import uuid4

import pytest

from app.errors import is_cuda_out_of_memory

from app.services import runtime, state
from app.api.routes import separation as separation_routes
from app.services import compute_device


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
    assert state.job_registry.get_job_artifacts(job["jobId"])[1] == state.job_registry.get_job_artifacts(repeat["jobId"])[1]
    assert len(fake_audio_tools) == 1
    assert fake_audio_tools[0][fake_audio_tools[0].index("--name") + 1] == "mdx"
    assert fake_audio_tools[0][fake_audio_tools[0].index("--device") + 1] == "cpu"
    assert job["device"] == {"type": "cpu", "name": "CPU"}
    assert client.post(f"/api/separations/{request_id}/cancel").status_code == 409


def test_gpu_preference_is_forwarded_and_reported(client, upload_audio, monkeypatch, fake_audio_tools):
    monkeypatch.setattr(separation_routes, "resolve_compute_device", lambda preference, language: ("cuda", "NVIDIA Test GPU"))
    response = upload_audio(device="cuda")
    assert response.status_code == 200, response.text
    assert fake_audio_tools[0][fake_audio_tools[0].index("--device") + 1] == "cuda"
    assert response.json()["device"] == {"type": "cuda", "name": "NVIDIA Test GPU"}


def test_automatic_device_uses_cuda_when_torch_reports_it(monkeypatch):
    monkeypatch.setattr(compute_device, "cuda_device_name", lambda: "NVIDIA Test GPU")
    assert compute_device.resolve_compute_device("auto", "fr") == ("cuda", "NVIDIA Test GPU")
    assert compute_device.resolve_compute_device("cpu", "fr") == ("cpu", "CPU")


def test_explicit_gpu_is_rejected_if_cuda_is_unavailable(monkeypatch):
    monkeypatch.setattr(compute_device, "cuda_device_name", lambda: None)
    with pytest.raises(Exception) as caught:
        compute_device.resolve_compute_device("cuda", "fr")
    assert caught.value.status_code == 400
    assert "GPU NVIDIA" in caught.value.messages[0]


def test_gpu_request_without_cuda_leaves_no_audio_files(upload_audio, storage, monkeypatch):
    monkeypatch.setattr(compute_device, "cuda_device_name", lambda: None)
    response = upload_audio(device="cuda")
    assert response.status_code == 400
    assert "NVIDIA GPU" in response.json()["detail"]
    assert list(storage.uploads.iterdir()) == []
    assert list(storage.jobs.iterdir()) == []


def test_cache_lease_and_clear_preserve_saved_project(client, upload_audio, saved_project, storage, wav_bytes):
    original = storage.library / saved_project["folderId"] / "projects" / saved_project["id"] / "source.wav"
    response = upload_audio(mode="detailed")
    assert response.status_code == 200
    active_job = response.json()
    assert client.delete("/api/cache").status_code == 409
    assert state.job_registry.get_job_artifacts(active_job["jobId"])[0].is_file()
    for url in active_job["stems"].values():
        assert client.get(url).content == wav_bytes
    cleared = client.delete("/api/cache")
    assert cleared.status_code == 200 and cleared.json()["cleared"] is True
    assert list(storage.jobs.iterdir()) == []
    assert list(storage.uploads.iterdir()) == []
    assert state.job_registry.get_job_artifacts(active_job["jobId"]) is None
    assert not state.job_registry.has_deliveries()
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
    assert state.job_registry.get(request_id).process is None
    assert client.get(previous["stems"]["vocals"]).content == wav_bytes
    assert len(list(storage.uploads.iterdir())) == 1
    assert {file.read_bytes() for file in storage.jobs.rglob("*.wav")} == {wav_bytes}


def test_incomplete_model_output_is_rejected_and_removed(client, upload_audio, storage, monkeypatch, wav_bytes):
    request_id = uuid4().hex

    async def incomplete_demucs(command, *args, generation=None):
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
    cached_stem = state.job_registry.get_job_artifacts(original["jobId"])[1] / "vocals.wav"
    cached_stem.write_bytes(b"")
    assert client.get(original["stems"]["vocals"]).status_code == 404
    regenerated = upload_audio()
    assert regenerated.status_code == 200 and regenerated.json()["cacheHit"] is False
    assert client.get(regenerated.json()["stems"]["vocals"]).content == wav_bytes
    assert len(fake_audio_tools) == 2


def test_refinement_runs_again_from_the_saved_original(client, saved_project, fake_audio_tools, wav_bytes, monkeypatch):
    monkeypatch.setattr(separation_routes, "resolve_compute_device", lambda preference, language: ("cpu", "CPU"))
    request_id = uuid4().hex
    response = client.post("/api/separations/refine", json={"projectId": saved_project["id"], "requestId": request_id})
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["cacheHit"] is False
    assert set(result["stems"]) == {"vocals", "accompaniment"}
    command = fake_audio_tools[-1]
    assert command[command.index("--name") + 1] == "htdemucs_ft"
    assert command[command.index("--overlap") + 1] == "0.5"
    assert command[command.index("--shifts") + 1] == "1"
    assert client.get(result["stems"]["vocals"]).content == wav_bytes
    assert client.get(f"/api/library/projects/{saved_project['id']}").json()["engine"] == "mdx"
    assert client.post("/api/separations/refine", json={"jobId": uuid4().hex}).status_code == 404


@pytest.mark.parametrize(("quality", "device", "expected_shifts"), [
    ("recommended", "cpu", "1"),
    ("recommended", "cuda", "2"),
    ("maximum", "cpu", "2"),
    ("maximum", "cuda", "4"),
])
def test_refinement_quality_scales_inference_shifts_by_device(
    client, saved_project, fake_audio_tools, monkeypatch, quality, device, expected_shifts,
):
    monkeypatch.setattr(
        separation_routes, "resolve_compute_device",
        lambda preference, language: (device, "Test GPU" if device == "cuda" else "CPU"),
    )
    response = client.post("/api/separations/refine", json={
        "projectId": saved_project["id"], "quality": quality, "device": device,
    })

    assert response.status_code == 200, response.text
    command = fake_audio_tools[-1]
    assert command[command.index("--shifts") + 1] == expected_shifts
    assert command[command.index("--overlap") + 1] == "0.5"


def test_refinement_rejects_unknown_quality_profile(client, saved_project, fake_audio_tools):
    existing_calls = len(fake_audio_tools)
    response = client.post("/api/separations/refine", json={
        "projectId": saved_project["id"], "quality": "unlimited",
    })

    assert response.status_code == 400
    assert len(fake_audio_tools) == existing_calls


@pytest.mark.parametrize("output", [
    "torch.OutOfMemoryError: CUDA out of memory. Tried to allocate 2.00 GiB",
    "RuntimeError: CUDA error: out of memory",
    "RuntimeError: CUDA outofmemoryerror during inference",
    "CUDA allocator allocation failed while reserving memory",
])
def test_cuda_out_of_memory_is_detected(output):
    assert is_cuda_out_of_memory(output)


@pytest.mark.parametrize("output", [
    "RuntimeError: DefaultCPUAllocator: not enough memory",
    "CUDA is available and the model loaded successfully",
    "Downloading: CUDA model weights",
])
def test_non_cuda_memory_messages_are_not_cuda_oom(output):
    assert not is_cuda_out_of_memory(output)


def test_cuda_oom_retries_with_a_smaller_demucs_segment(
    upload_audio, storage, wav_bytes, monkeypatch,
):
    monkeypatch.setattr(
        separation_routes, "resolve_compute_device",
        lambda preference, language: ("cuda", "NVIDIA Test GPU"),
    )
    attempts = []

    async def fail_once_then_succeed(command, request_id, source_dir, runtime_env, *, generation=None):
        attempts.append(command.copy())
        model = command[command.index("--name") + 1]
        output = storage.jobs / model / Path(command[-1]).stem
        if len(attempts) == 1:
            output.mkdir(parents=True)
            (output / "vocals.wav").write_bytes(b"partial output")
            return 1, "torch.cuda.OutOfMemoryError: CUDA out of memory", False, False
        assert not output.exists(), "partial GPU output must be removed before retry"
        output.mkdir(parents=True)
        for name in ("vocals", "drums", "bass", "other"):
            (output / f"{name}.wav").write_bytes(wav_bytes)
        return 0, "", False, False

    monkeypatch.setattr(separation_routes, "run_demucs_with_progress", fail_once_then_succeed)
    response = upload_audio(engine="htdemucs", mode="detailed", device="cuda")

    assert response.status_code == 200, response.text
    assert [command[command.index("--segment") + 1] for command in attempts] == ["6", "3"]
    assert [command[command.index("--device") + 1] for command in attempts] == ["cuda", "cuda"]
    assert response.json()["device"] == {"type": "cuda", "name": "NVIDIA Test GPU"}


@pytest.mark.parametrize(("language", "expected"), [
    ("fr", "choisissez le périphérique CPU"),
    ("en", "choose CPU as the compute device"),
])
def test_cuda_oom_after_shorter_retry_explains_cpu_fallback(
    client, upload_audio, storage, monkeypatch, language, expected,
):
    monkeypatch.setattr(
        separation_routes, "resolve_compute_device",
        lambda preference, lang: ("cuda", "NVIDIA Test GPU"),
    )
    attempts = []

    async def keep_failing(command, request_id, source_dir, runtime_env, *, generation=None):
        attempts.append(command.copy())
        output = storage.jobs / command[command.index("--name") + 1] / Path(command[-1]).stem
        output.mkdir(parents=True, exist_ok=True)
        (output / "vocals.wav").write_bytes(b"partial")
        return 1, "torch.cuda.OutOfMemoryError: CUDA out of memory", False, False

    monkeypatch.setattr(separation_routes, "run_demucs_with_progress", keep_failing)
    request_id = uuid4().hex
    response = upload_audio(engine="mdx", device="cuda", language=language, request_id=request_id)

    assert response.status_code == 500
    assert expected in response.json()["detail"]
    assert len(attempts) == 2
    assert [command[command.index("--segment") + 1] for command in attempts] == ["4", "2"]
    assert client.get(f"/api/separations/{request_id}").json()["error"] == "gpu"
    assert not list(storage.uploads.iterdir())
    assert not list(storage.jobs.rglob("*.wav"))


def test_unexpected_demucs_worker_failure_removes_partial_resources(
    client, upload_audio, storage, monkeypatch,
):
    async def crash_after_partial_output(command, request_id, source_dir, runtime_env, *, generation=None):
        output = storage.jobs / command[command.index("--name") + 1] / Path(command[-1]).stem
        output.mkdir(parents=True)
        (output / "vocals.wav").write_bytes(b"incomplete stem")
        raise RuntimeError("simulated worker failure")

    monkeypatch.setattr(separation_routes, "run_demucs_with_progress", crash_after_partial_output)
    request_id = uuid4().hex
    response = upload_audio(request_id=request_id)

    assert response.status_code == 500
    assert client.get(f"/api/separations/{request_id}").json()["status"] == "failed"
    assert state.job_registry.get(request_id).process is None
    assert not list(storage.uploads.iterdir())
    assert not list(storage.jobs.rglob("*.wav"))


def test_generated_cleanup_refuses_to_delete_a_library_project(storage):
    projects = storage.library / "folder" / "projects"
    project = projects / uuid4().hex
    project.mkdir(parents=True)
    original = project / "source.wav"
    original.write_bytes(b"user-owned project audio")

    separation_routes.discard_generated_directory(projects, project)

    assert original.read_bytes() == b"user-owned project audio"


def test_gpu_oom_cleanup_preserves_every_saved_project_file(
    saved_project, upload_audio, storage, monkeypatch,
):
    project_dir = storage.library / saved_project["folderId"] / "projects" / saved_project["id"]
    before = {path.relative_to(project_dir): path.read_bytes() for path in project_dir.rglob("*") if path.is_file()}
    monkeypatch.setattr(
        separation_routes, "resolve_compute_device",
        lambda preference, language: ("cuda", "NVIDIA Test GPU"),
    )

    async def out_of_memory(command, request_id, source_dir, runtime_env, *, generation=None):
        output = storage.jobs / command[command.index("--name") + 1] / Path(command[-1]).stem
        output.mkdir(parents=True, exist_ok=True)
        (output / "vocals.wav").write_bytes(b"partial cache only")
        return 1, "torch.cuda.OutOfMemoryError: CUDA out of memory", False, False

    monkeypatch.setattr(separation_routes, "run_demucs_with_progress", out_of_memory)
    response = upload_audio(engine="mdx", device="cuda")

    assert response.status_code == 500
    after = {path.relative_to(project_dir): path.read_bytes() for path in project_dir.rglob("*") if path.is_file()}
    assert after == before


def test_engine_catalog_is_generated_from_the_backend_registry(client):
    catalog = client.get("/api/separation/engines")
    assert catalog.status_code == 200
    entries = catalog.json()["engines"]
    assert {entry["id"] for entry in entries} == {
        engine_id for engine_id, config in separation_routes.ENGINE_REGISTRY.configs.items()
        if config.get("selectable", True)
    }
    assert all(entry["label"]["fr"] and entry["label"]["en"] for entry in entries)


def test_six_stem_model_is_available_in_the_engine_catalog(client):
    config = separation_routes.ENGINE_REGISTRY.get("htdemucs_6s")
    assert config["model"] == "htdemucs_6s"
    assert config["tracksByMode"]["six_stems"]
    assert "htdemucs_6s" in {entry["id"] for entry in client.get("/api/separation/engines").json()["engines"]}


def test_six_stem_backend_returns_and_caches_all_expected_stems(upload_audio, monkeypatch, wav_bytes):
    names = {"vocals", "drums", "bass", "guitar", "piano", "other"}
    first = upload_audio(mode="six_stems", engine="htdemucs_6s")
    assert first.status_code == 200, first.text
    result = first.json()
    assert set(result["stems"]) == names
    for url in result["stems"].values():
        assert separation_routes.is_storage_file(
            state.job_registry.get_job_artifacts(result["jobId"])[1] / f"{url.rsplit('/', 1)[-1]}.wav"
        )
    second = upload_audio(mode="six_stems", engine="htdemucs_6s")
    assert second.status_code == 200, second.text
    assert second.json()["cacheHit"] is True
    assert set(second.json()["stems"]) == names
