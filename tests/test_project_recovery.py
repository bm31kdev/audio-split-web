import json
import subprocess
import sys
import textwrap
from uuid import uuid4

import pytest

from app.services import project_store
from app.api.routes import projects as project_routes


def interrupt_python(script, *arguments):
    result = subprocess.run(
        [sys.executable, "-c", textwrap.dedent(script), *map(str, arguments)],
        capture_output=True, text=True, timeout=20, check=False,
    )
    assert result.returncode == 83, result.stderr or result.stdout


@pytest.mark.parametrize("when", ["before", "after"])
def test_process_exit_at_atomic_manifest_replacement(tmp_path, when):
    manifest = tmp_path / "project.json"
    original = {"name": "Version before interruption", "settings": {"vocals": {"volume": 100}}}
    previous = {"name": "Older backup"}
    new = {"name": "Complete updated version", "settings": {"vocals": {"volume": 75}}}
    project_store.write_json_atomic(manifest, previous)
    project_store.write_json_atomic(manifest, original)

    interrupt_python("""
        import json
        import os
        import sys
        from pathlib import Path
        from app.services import project_store

        manifest, when, payload = Path(sys.argv[1]), sys.argv[2], json.loads(sys.argv[3])
        replace = os.replace
        def replace_or_exit(source, destination):
            if destination != manifest:
                return replace(source, destination)
            if when == 'after':
                replace(source, destination)
            os._exit(83)

        project_store.os.replace = replace_or_exit
        project_store.write_json_atomic(manifest, payload)
    """, manifest, when, json.dumps(new))

    assert project_store.read_json(manifest) == (original if when == "before" else new)
    assert json.loads(manifest.with_suffix(".json.bak").read_bytes()) == original


def test_failed_backup_replacement_keeps_current_and_previous_manifest(tmp_path, monkeypatch):
    manifest = tmp_path / "project.json"
    project_store.write_json_atomic(manifest, {"name": "First"})
    project_store.write_json_atomic(manifest, {"name": "Current"})
    backup = manifest.with_suffix(".json.bak")
    old_primary, old_backup = manifest.read_bytes(), backup.read_bytes()
    replace = project_store.os.replace

    def fail_backup(source, destination):
        if destination == backup:
            raise PermissionError("Cannot replace the backup")
        replace(source, destination)

    monkeypatch.setattr(project_store.os, "replace", fail_backup)
    with pytest.raises(PermissionError):
        project_store.write_json_atomic(manifest, {"name": "Rejected"})
    assert manifest.read_bytes() == old_primary and backup.read_bytes() == old_backup
    assert {file.name for file in tmp_path.iterdir()} == {manifest.name, backup.name}


@pytest.mark.parametrize("damage", ["bad_schema", "missing"])
def test_recovery_checks_manifest_contents_and_can_restore_a_missing_primary(client, storage, saved_project, damage):
    endpoint = f"/api/library/projects/{saved_project['id']}"
    assert client.put(endpoint, json={"name": "New mix"}).is_success
    manifest = storage.library / saved_project["folderId"] / "projects" / saved_project["id"] / "project.json"
    if damage == "bad_schema":
        manifest.write_text(json.dumps({**saved_project, "stems": ["unknown"]}), encoding="utf-8")
    else:
        manifest.unlink()
    backup = manifest.with_suffix(".json.bak").read_bytes()
    assert client.get(endpoint).json()["name"] == saved_project["name"]
    assert manifest.read_bytes() == backup


@pytest.mark.parametrize("phase", ["before_manifest", "before_publish", "after_publish"])
def test_restart_after_a_real_process_exit_during_project_save(client, open_client, storage, saved_project, wav_bytes, phase):
    previous_id = saved_project["id"]
    folder_id = saved_project["folderId"]
    job_id, new_id = uuid4().hex, uuid4().hex
    source_dir = storage.uploads / job_id
    source_dir.mkdir()
    source = source_dir / "audio.wav"
    source.write_bytes(wav_bytes)
    stems = storage.jobs / "mdx" / "test-separation"
    stems.mkdir(parents=True)
    for name in ("vocals.wav", "no_vocals.wav"):
        (stems / name).write_bytes(wav_bytes)

    interrupt_python("""
        import os
        import sys
        from pathlib import Path
        from uuid import UUID

        from fastapi.testclient import TestClient
        from app import main
        from app.services import diagnostics, project_store, state
        from app.api.routes import projects as project_routes

        library, source, stems, logs = map(Path, sys.argv[1:5])
        job_id, folder_id, new_id, phase = sys.argv[5:]
        project_routes.LIBRARY = project_store.LIBRARY = library
        project_routes.UPLOADS = source.parent.parent
        project_routes.JOBS = stems.parent.parent
        diagnostics.journal = diagnostics.TechnicalJournal(logs)
        state.job_registry.set_job_artifacts(job_id, job_id, source=source, stems=stems)
        project_routes.uuid.uuid4 = lambda: UUID(new_id)

        destination = library / folder_id / 'projects' / new_id
        staging = destination.with_name('.save-' + new_id)
        replace, rename = os.replace, os.rename
        def replace_or_exit(source, target):
            if phase == 'before_manifest' and target == staging / 'project.json':
                os._exit(83)
            return replace(source, target)

        def rename_or_exit(source, target):
            if target != destination:
                return rename(source, target)
            if phase == 'after_publish':
                rename(source, target)
            os._exit(83)

        os.replace, os.rename = replace_or_exit, rename_or_exit
        origin = 'http://127.0.0.1:8000'
        with TestClient(main.app, base_url=origin, headers={'Origin': origin}) as client:
            response = client.post(f'/api/library/folders/{folder_id}/projects', json={
                'jobId': job_id, 'name': 'Interrupted mix', 'mode': 'simple', 'engine': 'mdx',
            })
            raise AssertionError((response.status_code, response.text))
    """, storage.library, source, stems, storage.logs, job_id, folder_id, new_id, phase)

    projects = storage.library / folder_id / "projects"
    with open_client() as restarted:
        recovery = restarted.get("/api/library").json()["recovery"]
        assert recovery == {"restored": int(phase == "before_publish"), "discarded": int(phase == "before_manifest")}
        current = restarted.get(f"/api/library/projects/{new_id}/vocals")
        if phase == "before_manifest":
            assert current.status_code == 404
        else:
            assert current.content == wav_bytes
            assert (projects / new_id / "source.wav").read_bytes() == wav_bytes
        assert restarted.get(f"/api/library/projects/{previous_id}/vocals").content == wav_bytes
    assert not (projects / f".save-{new_id}").exists()
    assert source.read_bytes() == wav_bytes


def test_recovery_retries_complete_stages_and_ignores_unrecognized_folders(client, storage, saved_project, wav_bytes, monkeypatch):
    projects = storage.library / saved_project["folderId"] / "projects"
    project_id = uuid4().hex
    staging = projects / f".save-{project_id}"
    staging.mkdir()
    (staging / "stems").mkdir()
    for relative in ("source.wav", "stems/vocals.wav", "stems/no_vocals.wav"):
        (staging / relative).write_bytes(wav_bytes)
    project_store.write_json_atomic(staging / "project.json", {**saved_project, "id": project_id})
    unrelated = projects / ".save-personal"
    unrelated.mkdir()
    (unrelated / "original.wav").write_bytes(wav_bytes)

    with monkeypatch.context() as locked:
        def fail_rename(*args):
            raise PermissionError("locked while recovery runs")

        locked.setattr(project_routes.os, "rename", fail_rename)
        assert project_routes.recover_interrupted_project_writes() == (0, 0)
    assert (staging / "source.wav").read_bytes() == wav_bytes
    assert project_routes.recover_interrupted_project_writes() == (1, 0)
    assert (unrelated / "original.wav").read_bytes() == wav_bytes
    assert client.get(f"/api/library/projects/{project_id}/vocals").content == wav_bytes
