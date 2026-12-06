import math
import shutil
from pathlib import Path
from subprocess import CompletedProcess
from types import SimpleNamespace
from uuid import uuid4

import pytest

from app.api.routes import transforms as transform_routes


def test_noop_uses_saved_audio_without_calling_ffmpeg(client, saved_project, monkeypatch, wav_bytes):
    def unexpected_ffmpeg():
        pytest.fail("A neutral transform should return the original stems")

    monkeypatch.setattr(transform_routes, "find_ffmpeg", unexpected_ffmpeg)
    response = client.post("/api/transforms", json={"projectId": saved_project["id"], "tempoRatio": 1, "pitchSemitones": 0})
    assert response.status_code == 200
    result = response.json()
    assert result["transformId"] is None
    assert result["stems"] == {
        name: f"/api/library/projects/{saved_project['id']}/{name}" for name in saved_project["stems"]
    }
    assert client.get(result["stems"]["vocals"]).content == wav_bytes


@pytest.mark.parametrize("invalid", [
    {"tempoRatio": 2.2},
    {"pitchSemitones": "not numeric"},
    {"pitchSemitones": True},
    {"pitchTargets": ["other"]},
    {"pitchTargets": "accompaniment"},
])
def test_invalid_transform_keeps_the_original_and_creates_no_output(
    client, storage, saved_project, wav_bytes, monkeypatch, invalid,
):
    monkeypatch.setattr(transform_routes, "find_ffmpeg", lambda: None)
    endpoint = f"/api/library/projects/{saved_project['id']}/vocals"
    assert client.post("/api/transforms", json={"projectId": saved_project["id"], **invalid}).status_code == 400
    assert not (storage.jobs / "transforms").exists()
    assert client.get(endpoint).content == wav_bytes


def test_transform_targets_only_selected_pitch_track_and_caches_render(client, saved_project, monkeypatch, wav_bytes):
    parameters = {}

    def ffmpeg(command, **kwargs):
        if "-filters" in command:
            return CompletedProcess(command, 0, "rubberband", "")
        source = Path(command[command.index("-i") + 1])
        parameters[source.name] = command[command.index("-af") + 1]
        shutil.copyfile(source, command[-1])
        return CompletedProcess(command, 0, "", "")

    monkeypatch.setattr(transform_routes, "find_ffmpeg", lambda: "ffmpeg-test")
    monkeypatch.setattr(transform_routes, "subprocess", SimpleNamespace(run=ffmpeg))
    payload = {
        "projectId": saved_project["id"], "requestId": uuid4().hex,
        "tempoRatio": 1.25, "pitchSemitones": 3, "pitchTargets": ["accompaniment"],
    }
    first = client.post("/api/transforms", json=payload)
    assert first.status_code == 200, first.text
    render = first.json()
    assert render["cacheHit"] is False
    assert parameters["vocals.wav"] == "rubberband=tempo=1.25000000:pitch=1.00000000"
    expected_ratio = math.pow(2, 3 / 12)
    assert parameters["no_vocals.wav"] == f"rubberband=tempo=1.25000000:pitch={expected_ratio:.8f}"
    progress = client.get(f"/api/transforms/progress/{payload['requestId']}").json()
    assert progress["status"] == "completed"
    assert progress["completed"] == progress["total"] == 2
    assert client.get(render["stems"]["accompaniment"]).content == wav_bytes

    monkeypatch.setattr(transform_routes, "find_ffmpeg", lambda: None)
    repeat = client.post("/api/transforms", json=payload).json()
    assert repeat["transformId"] == render["transformId"] and repeat["cacheHit"] is True


def test_failed_render_cleans_partial_files_and_records_failure(client, storage, saved_project, monkeypatch, wav_bytes):
    def ffmpeg(command, **kwargs):
        if "-filters" in command:
            return CompletedProcess(command, 0, "rubberband", "")
        Path(command[-1]).write_bytes(b"partial render")
        return CompletedProcess(command, 1, "", "Test render failure")

    monkeypatch.setattr(transform_routes, "find_ffmpeg", lambda: "ffmpeg-test")
    monkeypatch.setattr(transform_routes, "subprocess", SimpleNamespace(run=ffmpeg))
    request_id = uuid4().hex
    response = client.post("/api/transforms", json={
        "projectId": saved_project["id"], "requestId": request_id, "tempoRatio": 1.2,
    })
    assert response.status_code == 500
    assert client.get(f"/api/transforms/progress/{request_id}").json()["status"] == "failed"
    assert list((storage.jobs / "transforms").iterdir()) == []
    assert client.get(f"/api/library/projects/{saved_project['id']}/vocals").content == wav_bytes
