import json
import subprocess
import sys
import textwrap

import pytest

from app import project_store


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
        from app import project_store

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
