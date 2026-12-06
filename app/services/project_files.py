from __future__ import annotations

import os
import re
import shutil
from contextlib import contextmanager, suppress
from pathlib import Path

from fastapi import HTTPException

from ..config import ALLOWED
from ..errors import ErrorCode, StudioError
from . import project_store
from .project_store import (
    is_direct_storage_path, is_storage_file, read_folder_manifest, read_project_manifest,
    remove_direct_child_directory, require_direct_storage_path, safe_id,
    validate_project_manifest, write_json_atomic,
)


LIBRARY_LIMIT_MESSAGE = (
    "Cette opération dépasserait la limite de 20 Gio de la bibliothèque. Exportez des projets pour libérer de la place avant de réessayer.",
    "This operation would exceed the 20 GiB library limit. Archive projects and free up space before trying again.",
)


MISSING_AUDIO_MESSAGE = ("Des pistes de ce projet sont introuvables. Restaurez une archive ou relancez la séparation.", "Some of the project's tracks are missing. Restore an archive or separate the track again.")


STEM_FILES = {"vocals": "vocals.wav", "accompaniment": "no_vocals.wav", "drums": "drums.wav", "bass": "bass.wav", "guitar": "guitar.wav", "piano": "piano.wav", "other": "other.wav"}


def read_project_metadata(path: Path) -> dict:
    metadata = read_project_manifest(path.parent)
    metadata.pop("markers", None)  # Ignore metadata from older versions of the timeline.
    return metadata


def project_audio(directory: Path, names: list[str]) -> tuple[Path, list[Path]]:
    sources = [path for path in directory.glob("source.*") if path.suffix.lower() in ALLOWED and is_storage_file(path)]
    stems = [directory / "stems" / STEM_FILES[name] for name in names]
    if len(sources) != 1 or any(not is_storage_file(path) or path.stat().st_size == 0 for path in (*sources, *stems)):
        raise StudioError(ErrorCode.FILE, status=500, messages=MISSING_AUDIO_MESSAGE)
    return sources[0], stems


def copy_audio_file(source: Path, target: Path) -> None:
    with source.open("rb") as source_stream, target.open("xb") as target_stream:
        shutil.copyfileobj(source_stream, target_stream, length=1024 * 1024)
        target_stream.flush()
        os.fsync(target_stream.fileno())


def copy_project_audio(source: Path, stems: list[Path], staging: Path) -> None:
    (staging / "stems").mkdir()
    copy_audio_file(source, staging / f"source{source.suffix.lower()}")
    for stem in stems:
        copy_audio_file(stem, staging / "stems" / stem.name)


@contextmanager
def staged_project(destination: Path, operation: str):
    staging = destination.with_name(f".{operation}-{destination.name}")
    require_direct_storage_path(staging)
    staging.mkdir()
    try:
        yield staging
    finally:
        # A published manifest marks a complete stage. Keep it if a rename
        # fails so the next server start can retry rather than delete it.
        if is_direct_storage_path(staging) and staging.is_dir() and not os.path.lexists(staging / "project.json"):
            shutil.rmtree(staging, ignore_errors=True)


def publish_project(staging: Path, destination: Path, metadata: dict) -> None:
    validate_project_manifest(metadata, destination, destination.parent.parent.name)
    write_json_atomic(staging / "project.json", metadata, keep_backup=False)
    promote_staged_project(staging, destination)


def replace_project_directory(staging: Path, destination: Path) -> None:
    """Swap a complete project directory, keeping the old one until promotion succeeds."""
    backup = destination.with_name(f".backup-{destination.name}")
    require_direct_storage_path(staging)
    require_direct_storage_path(destination)
    require_direct_storage_path(backup)
    if backup.exists():
        raise FileExistsError("A previous project replacement still needs recovery.")
    os.rename(destination, backup)
    try:
        os.rename(staging, destination)
    except BaseException:
        with suppress(OSError):
            os.rename(backup, destination)
        raise
    try:
        remove_direct_child_directory(destination.parent, backup, ignore_errors=True)
    except OSError:
        # Startup recovery removes the backup after validating the new project.
        pass


def promote_staged_project(staging: Path, destination: Path) -> None:
    require_direct_storage_path(staging)
    require_direct_storage_path(destination)
    if os.path.lexists(destination):
        raise FileExistsError(f"Project destination already exists: {destination}")
    os.rename(staging, destination)


def recover_interrupted_project_writes() -> tuple[int, int]:
    """Promote complete stages and discard only validated, unfinished stage names."""
    recovered = discarded = 0
    if not is_direct_storage_path(project_store.LIBRARY):
        return recovered, discarded
    for folder_dir in project_store.LIBRARY.iterdir():
        if not safe_id(folder_dir.name) or not is_direct_storage_path(folder_dir) or not folder_dir.is_dir():
            continue
        try:
            read_folder_manifest(folder_dir)
        except (OSError, HTTPException):
            continue
        projects_dir = folder_dir / "projects"
        if not is_direct_storage_path(projects_dir) or not projects_dir.is_dir():
            continue
        for backup in projects_dir.iterdir():
            match = re.fullmatch(r"\.backup-([0-9a-f]{32})", backup.name)
            if match is None or not is_direct_storage_path(backup) or not backup.is_dir():
                continue
            project_id = match[1]
            destination = projects_dir / project_id
            staging = projects_dir / f".update-{project_id}"
            try:
                require_direct_storage_path(destination)
                if destination.is_dir():
                    current = read_project_manifest(destination, expected_id=project_id)
                    project_audio(destination, current["stems"])
                    remove_direct_child_directory(projects_dir, backup, ignore_errors=True)
                    recovered += 1
                    continue

                # Finish a fully written replacement; otherwise put the old project back.
                try:
                    candidate = read_project_manifest(staging, expected_id=project_id, recover=False)
                    project_audio(staging, candidate["stems"])
                    os.rename(staging, destination)
                    remove_direct_child_directory(projects_dir, backup, ignore_errors=True)
                    recovered += 1
                except (OSError, HTTPException):
                    previous = read_project_manifest(backup, expected_id=project_id)
                    project_audio(backup, previous["stems"])
                    os.rename(backup, destination)
                    recovered += 1
            except (OSError, HTTPException):
                # Keep both copies if validation or recovery fails; never guess which to delete.
                continue

        for staging in projects_dir.iterdir():
            match = re.fullmatch(r"\.(save|import|update)-([0-9a-f]{32})", staging.name)
            if match is None or not is_direct_storage_path(staging) or not staging.is_dir():
                continue
            project_id = match[2]
            destination = projects_dir / project_id
            if match[1] == "update":
                if destination.is_dir() and not (projects_dir / f".backup-{project_id}").exists():
                    remove_direct_child_directory(projects_dir, staging, ignore_errors=True)
                    discarded += 1
                continue
            try:
                manifest = staging / "project.json"
                try:
                    manifest.lstat()
                except FileNotFoundError:
                    if os.path.lexists(manifest.with_suffix(".json.bak")):
                        continue
                    shutil.rmtree(staging)
                    discarded += 1
                    continue
                metadata = read_project_manifest(staging, expected_id=project_id, recover=False)
                project_audio(staging, metadata["stems"])
                promote_staged_project(staging, destination)
                recovered += 1
            except (OSError, HTTPException):
                # On validation, collision or permission failure leave the
                # stage on disk for another recovery attempt.
                continue
    return recovered, discarded


def unique_project_name(name: str, projects_dir: Path) -> tuple[str, bool]:
    """Keep imported project names unique within their destination folder."""
    existing_names = set()
    for project_dir in projects_dir.iterdir():
        if not safe_id(project_dir.name) or not is_direct_storage_path(project_dir) or not project_dir.is_dir():
            continue
        try:
            project = read_project_manifest(project_dir)
            existing = project.get("name")
            if isinstance(existing, str):
                existing_names.add(existing.casefold())
        except (HTTPException, OSError):
            continue
    if name.casefold() not in existing_names:
        return name, False
    number = 2
    while True:
        suffix = f" ({number})"
        candidate = f"{name[:120 - len(suffix)].rstrip()}{suffix}"
        if candidate.casefold() not in existing_names:
            return candidate, True
        number += 1
