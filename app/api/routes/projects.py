from __future__ import annotations

import json
import os
import re
import shutil
import stat
import tempfile
import uuid
import zipfile
import zlib
from contextlib import contextmanager, suppress
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask
from starlette.concurrency import run_in_threadpool

from ...config import (
    ALLOWED, LIBRARY, MAX_LIBRARY_BYTES, MAX_MANIFEST_BYTES, MAX_PROJECT_ARCHIVE_BYTES, MIN_FREE_DISK_BYTES,
    JOBS, UPLOADS,
)
from ...errors import ErrorCode, StudioError, classify_exception
from ...services.state import job_sources, job_stems, job_registry
from ...services.runtime import measure_tree_bytes, remove_temp_file, serialized_cache_operation

from ...services.project_store import (
    folder_path, has_manifest, is_direct_storage_path, is_storage_file, project_path, read_folder_manifest,
    read_project_manifest, remove_direct_child_directory, require_direct_storage_path, safe_id,
    validate_project_manifest, validate_project_state, validate_mix_transform,
    strip_transient_automation_fields, write_json_atomic,
)
from ...services.separation_engines import SUPPORTED_ENGINES, normalize_engine

router = APIRouter()
project_recovery_status = {"restored": 0, "discarded": 0}
LIBRARY_LIMIT_MESSAGE = (
    "Cette opération dépasserait la limite de 20 Gio de la bibliothèque. Exportez des projets pour libérer de la place avant de réessayer.",
    "This operation would exceed the 20 GiB library limit. Archive projects and free up space before trying again.",
)
FOLDER_NAME_MESSAGE = ("Saisissez un nom de dossier de 1 à 80 caractères.", "Enter a folder name between 1 and 80 characters.")
PROJECT_NAME_MESSAGE = ("Saisissez un nom de projet de 1 à 120 caractères.", "Enter a project name between 1 and 120 characters.")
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
    if not is_direct_storage_path(LIBRARY):
        return recovered, discarded
    for folder_dir in LIBRARY.iterdir():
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

@router.get("/api/library")
def list_library():
    """The local folders and JSON manifests are the library; there is no database."""
    folders = []
    warnings = []
    require_direct_storage_path(LIBRARY)
    for path in LIBRARY.iterdir():
        manifest = path / "folder.json"
        if not safe_id(path.name) or not is_direct_storage_path(path) or not path.is_dir() or not has_manifest(manifest):
            continue
        try:
            folder = read_folder_manifest(path)
        except (OSError, HTTPException):
            warnings.append({"kind": "folder", "id": path.name})
            continue
        projects = []
        folder_bytes = 0
        projects_dir = path / "projects"
        project_dirs = projects_dir.glob("*/") if is_direct_storage_path(projects_dir) else ()
        for project_dir in project_dirs:
            metadata = project_dir / "project.json"
            if safe_id(project_dir.name) and has_manifest(metadata):
                try:
                    project = read_project_metadata(metadata)
                    if any(not is_storage_file(project_dir / "stems" / STEM_FILES[name]) for name in project["stems"]):
                        raise StudioError(ErrorCode.FILE, status=500, messages=MISSING_AUDIO_MESSAGE)
                    project["sizeBytes"] = measure_tree_bytes(project_dir)
                    folder_bytes += project["sizeBytes"]
                    projects.append(project)
                except (OSError, HTTPException):
                    warnings.append({"kind": "project", "id": project_dir.name, "folderId": folder["id"]})
        folder["projects"] = sorted(projects, key=lambda project: project.get("updatedAt", ""), reverse=True)
        folder_bytes = measure_tree_bytes(path)
        folder["sizeBytes"] = folder_bytes
        folders.append(folder)
    project_bytes = sum(folder["sizeBytes"] for folder in folders)
    job_bytes, upload_bytes = measure_tree_bytes(JOBS), measure_tree_bytes(UPLOADS)
    return {"folders": sorted(folders, key=lambda folder: folder.get("createdAt", "")), "warnings": warnings, "recovery": dict(project_recovery_status), "storage": {"libraryBytes": project_bytes, "projectBytes": project_bytes, "jobBytes": job_bytes, "uploadBytes": upload_bytes, "temporaryBytes": job_bytes + upload_bytes, "libraryLimitBytes": MAX_LIBRARY_BYTES, "cacheLimitBytes": 10 * 1024**3, "freeBytes": shutil.disk_usage(LIBRARY).free}}


@router.post("/api/library/folders")
def create_folder(payload: dict):
    name = str(payload.get("name", "")).strip()
    if not name or len(name) > 80:
        raise StudioError(ErrorCode.INVALID_REQUEST, messages=FOLDER_NAME_MESSAGE)
    folder_id = uuid.uuid4().hex
    path = LIBRARY / folder_id
    require_direct_storage_path(path)
    (path / "projects").mkdir(parents=True)
    now = datetime.now(timezone.utc).isoformat()
    write_json_atomic(path / "folder.json", {"id": folder_id, "name": name, "createdAt": now})
    return {"id": folder_id, "name": name, "createdAt": now, "projects": []}


@router.patch("/api/library/folders/{folder_id}")
def rename_folder(folder_id: str, payload: dict):
    path = folder_path(folder_id)
    name = str(payload.get("name", "")).strip()
    if not name or len(name) > 80:
        raise StudioError(ErrorCode.INVALID_REQUEST, messages=FOLDER_NAME_MESSAGE)
    folder = read_folder_manifest(path)
    folder["name"] = name
    write_json_atomic(path / "folder.json", folder)
    return folder


@router.delete("/api/library/folders/{folder_id}")
@serialized_cache_operation
async def delete_folder(folder_id: str, payload: dict):
    path = folder_path(folder_id)
    folder = read_folder_manifest(path)
    if payload.get("confirmation") != folder["name"]:
        raise StudioError(ErrorCode.CONFLICT, messages=("Saisissez le nom exact du dossier pour confirmer sa suppression.", "Type the exact folder name to confirm deletion."))
    await run_in_threadpool(remove_direct_child_directory, LIBRARY, path)
    return {"deleted": True}


@router.post("/api/library/folders/{folder_id}/projects")
@serialized_cache_operation
async def save_project(folder_id: str, payload: dict):
    payload = strip_transient_automation_fields(payload)
    parent = folder_path(folder_id)
    job_id = str(payload.get("jobId", ""))
    record = job_registry.get(job_id)
    source = record.source if record and record.source else job_sources.get(job_id)
    stems = record.stems if record and record.stems else job_stems.get(job_id)
    if not source or not is_storage_file(source) or not stems or not is_direct_storage_path(stems) or not stems.is_dir():
        raise StudioError(ErrorCode.FILE, status=404, messages=("La séparation n’est plus disponible. Relancez-la avant d’enregistrer.", "The separation is unavailable. Separate the track again before saving."))
    title = str(payload.get("name", "")).strip()
    if not title or len(title) > 120:
        raise StudioError(ErrorCode.INVALID_REQUEST, messages=PROJECT_NAME_MESSAGE)
    mode = payload.get("mode", "simple")
    engine = payload.get("engine", "fast")
    if not isinstance(mode, str) or mode not in {"simple", "detailed", "six_stems"} or not isinstance(engine, str) or engine not in SUPPORTED_ENGINES:
        raise HTTPException(400, "Project separation settings are invalid.")
    engine = normalize_engine(engine)
    source_name = str(payload.get("sourceName", source.name))
    if len(source_name) > 1024:
        raise HTTPException(400, "Project source filename is too long.")
    validate_project_state(payload)
    transform = validate_mix_transform(payload.get("transform", {}))
    available = {
        "simple": ["vocals", "accompaniment"],
        "detailed": ["vocals", "drums", "bass", "other"],
        "six_stems": ["vocals", "drums", "bass", "guitar", "piano", "other"],
    }[mode]
    stem_paths = [stems / STEM_FILES[name] for name in available]
    if any(not is_storage_file(path) or path.stat().st_size == 0 for path in stem_paths):
        raise StudioError(ErrorCode.FILE, status=404, messages=MISSING_AUDIO_MESSAGE)
    project_bytes = source.stat().st_size + sum(path.stat().st_size for path in stem_paths)
    library_bytes = measure_tree_bytes(LIBRARY)
    if library_bytes + project_bytes > MAX_LIBRARY_BYTES:
        raise StudioError(ErrorCode.DISK, messages=LIBRARY_LIMIT_MESSAGE)
    if shutil.disk_usage(parent).free < project_bytes + MIN_FREE_DISK_BYTES:
        raise HTTPException(507, "There is not enough free disk space to save this project.")
    project_id = uuid.uuid4().hex
    destination = parent / "projects" / project_id
    try:
        with staged_project(destination, "save") as staging:
            await run_in_threadpool(copy_project_audio, source, stem_paths, staging)
            now = datetime.now(timezone.utc).isoformat()
            metadata = {"schemaVersion": 1, "id": project_id, "folderId": folder_id, "name": title, "sourceName": source_name, "mode": mode, "engine": engine, "stems": available, "settings": payload.get("settings", {}), "automation": payload.get("automation", {}), "effects": payload.get("effects", {}), "smoothing": payload.get("smoothing", {}), "transform": transform, "createdAt": now, "updatedAt": now}
            await run_in_threadpool(publish_project, staging, destination, metadata)
    except OSError as exc:
        raise StudioError(classify_exception(exc), technical="Could not save the local project.") from exc
    return metadata


@router.get("/api/library/projects/{project_id}/archive")
def export_project_archive(project_id: str):
    project_dir = project_path(project_id)
    metadata = read_project_metadata(project_dir / "project.json")
    manifest = json.dumps(metadata, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    source, stems = project_audio(project_dir, metadata["stems"])
    files = [(source, source.name)] + [(path, f"stems/{path.name}") for path in stems]
    archive_size = len(manifest) + sum(path.stat().st_size for path, _ in files)
    if archive_size > MAX_PROJECT_ARCHIVE_BYTES:
        raise HTTPException(413, "This project is too large to export as one archive.")
    if shutil.disk_usage(tempfile.gettempdir()).free < archive_size + MIN_FREE_DISK_BYTES:
        raise HTTPException(507, "There is not enough temporary disk space to export this project.")

    with tempfile.NamedTemporaryFile(prefix="audiosplit-project-", suffix=".zip", delete=False) as temporary_archive:
        archive_path = Path(temporary_archive.name)
    try:
        with zipfile.ZipFile(archive_path, "w", compression=zipfile.ZIP_STORED, allowZip64=True) as archive:
            archive.writestr("project.json", manifest)
            for path, member in files:
                archive.write(path, arcname=member)
        if archive_path.stat().st_size > MAX_PROJECT_ARCHIVE_BYTES:
            raise HTTPException(413, "This project is too large to export as one archive.")
        with zipfile.ZipFile(archive_path, "r") as archive:
            if archive.namelist() != ["project.json", *(member for _, member in files)] or archive.testzip() is not None:
                raise HTTPException(500, "The project archive could not be verified after export.")
    except BaseException:
        remove_temp_file(archive_path)
        raise
    return FileResponse(archive_path, media_type="application/zip", filename=f"audiosplit-project-{project_id}.zip", background=BackgroundTask(remove_temp_file, archive_path))


@router.get("/api/library/folders/{folder_id}/archive")
def export_folder_archive(folder_id: str):
    folder_dir = folder_path(folder_id)
    folder = read_folder_manifest(folder_dir)
    folder_manifest = json.dumps(folder, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    projects_dir = folder_dir / "projects"
    require_direct_storage_path(projects_dir)
    projects = []
    archive_size = len(folder_manifest)

    for project_dir in projects_dir.iterdir():
        if not project_dir.is_dir():
            continue
        if not safe_id(project_dir.name) or not is_direct_storage_path(project_dir):
            raise StudioError(ErrorCode.FILE, status=500, messages=("Le dossier contient un projet dont le chemin n’est pas sûr.", "The folder contains a project with an unsafe path."))
        metadata_path = project_dir / "project.json"
        metadata = read_project_metadata(metadata_path)
        if metadata.get("id") != project_dir.name or metadata.get("folderId") != folder_id:
            raise StudioError(ErrorCode.FILE, status=500, messages=("Le manifeste d’un projet ne correspond pas au dossier.", "A project manifest does not match its folder."))
        source, stems = project_audio(project_dir, metadata["stems"])
        project_manifest = json.dumps(metadata, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        files = [(source, f"projects/{project_dir.name}/source{source.suffix.lower()}")]
        files.extend((path, f"projects/{project_dir.name}/stems/{path.name}") for path in stems)
        archive_size += len(project_manifest) + sum(path.stat().st_size for path, _ in files)
        projects.append((project_dir.name, project_manifest, files))

    if archive_size > MAX_LIBRARY_BYTES:
        raise HTTPException(413, "This folder is too large to export as one archive.")
    if shutil.disk_usage(tempfile.gettempdir()).free < archive_size + MIN_FREE_DISK_BYTES:
        raise HTTPException(507, "There is not enough temporary disk space to export this folder.")

    with tempfile.NamedTemporaryFile(prefix="audiosplit-folder-", suffix=".zip", delete=False) as temporary_archive:
        archive_path = Path(temporary_archive.name)
    try:
        with zipfile.ZipFile(archive_path, "w", compression=zipfile.ZIP_STORED, allowZip64=True) as archive:
            archive.writestr("folder.json", folder_manifest)
            expected_members = ["folder.json"]
            for project_id, manifest, files in projects:
                manifest_member = f"projects/{project_id}/project.json"
                archive.writestr(manifest_member, manifest)
                expected_members.append(manifest_member)
                for path, member in files:
                    archive.write(path, arcname=member)
                    expected_members.append(member)
        if archive_path.stat().st_size > MAX_LIBRARY_BYTES:
            raise HTTPException(413, "This folder is too large to export as one archive.")
        with zipfile.ZipFile(archive_path, "r") as archive:
            if archive.namelist() != expected_members or archive.testzip() is not None:
                raise HTTPException(500, "The folder archive could not be verified after export.")
    except BaseException:
        remove_temp_file(archive_path)
        raise
    return FileResponse(
        archive_path,
        media_type="application/zip",
        filename=f"audiosplit-folder-{folder_id}.zip",
        background=BackgroundTask(remove_temp_file, archive_path),
    )


@router.post("/api/library/folders/import")
@serialized_cache_operation
async def import_folder_archive(file: UploadFile = File(...)):
    if file.size is not None and file.size > MAX_LIBRARY_BYTES:
        raise HTTPException(413, "Folder archive exceeds the 20 GiB limit.")
    if shutil.disk_usage(LIBRARY).free < MIN_FREE_DISK_BYTES:
        raise HTTPException(507, "There is not enough free disk space to restore this folder.")

    def restore_archive():
        folder_staging = None
        try:
            file.file.seek(0)
            with zipfile.ZipFile(file.file, "r") as archive:
                entries = archive.infolist()
                if not entries or len(entries) > 40_001:
                    raise HTTPException(400, "Folder archive contains an invalid file list.")
                names = [entry.filename for entry in entries]
                if len(names) != len(set(names)) or any(
                    "\\" in name or name.startswith("/")
                    or any(part in {"", ".", ".."} for part in name.split("/"))
                    for name in names
                ):
                    raise HTTPException(400, "Folder archive contains unsafe file paths.")
                if any(entry.is_dir() or stat.S_ISLNK((entry.external_attr >> 16) & 0xFFFF) for entry in entries):
                    raise HTTPException(400, "Folder archive cannot contain directories or symbolic links.")
                if any(entry.flag_bits & 0x1 for entry in entries):
                    raise HTTPException(400, "Encrypted folder archives are not supported.")
                if any(entry.compress_type not in {zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED} for entry in entries):
                    raise HTTPException(400, "Folder archive uses an unsupported compression method.")
                unpacked_bytes = sum(entry.file_size for entry in entries)
                if any(entry.file_size < 0 for entry in entries) or unpacked_bytes > MAX_LIBRARY_BYTES:
                    raise HTTPException(413, "Unpacked folder archive exceeds the 20 GiB limit.")
                folder_entry = next((entry for entry in entries if entry.filename == "folder.json"), None)
                if not folder_entry or folder_entry.file_size > MAX_MANIFEST_BYTES:
                    raise HTTPException(400, "Folder archive has no valid folder manifest.")
                try:
                    archived_folder = json.loads(archive.read(folder_entry).decode("utf-8"))
                    if not isinstance(archived_folder, dict):
                        raise ValueError("Folder manifest root must be an object")
                    archived_folder_id = archived_folder.get("id")
                    folder_name = archived_folder.get("name")
                    folder_created = archived_folder.get("createdAt")
                    if (
                        not safe_id(archived_folder_id)
                        or not isinstance(folder_name, str) or not folder_name.strip() or len(folder_name) > 80
                        or not isinstance(folder_created, str) or not folder_created
                    ):
                        raise ValueError("Invalid folder metadata")
                except (UnicodeDecodeError, json.JSONDecodeError, TypeError, ValueError) as exc:
                    raise HTTPException(400, "Folder archive manifest is invalid.") from exc
                manifest_bytes = folder_entry.file_size

                project_manifest_names = {
                    entry.filename for entry in entries
                    if re.fullmatch(r"projects/[0-9a-f]{32}/project\.json", entry.filename)
                }
                project_ids = sorted(name.split("/")[1] for name in project_manifest_names)
                if len(project_ids) > 5_000 or len(project_ids) != len(project_manifest_names):
                    raise HTTPException(400, "Folder archive contains an invalid project list.")

                imported_projects = []
                expected_names = {"folder.json"}
                for old_project_id in project_ids:
                    manifest_name = f"projects/{old_project_id}/project.json"
                    manifest_entry = archive.getinfo(manifest_name)
                    manifest_bytes += manifest_entry.file_size
                    if manifest_entry.file_size > MAX_MANIFEST_BYTES or manifest_bytes > 64 * 1024 * 1024:
                        raise HTTPException(413, "A project manifest in the folder archive is too large.")
                    try:
                        metadata = json.loads(archive.read(manifest_entry).decode("utf-8"))
                        if not isinstance(metadata, dict):
                            raise ValueError("Project manifest root must be an object")
                        metadata.pop("markers", None)
                        validate_project_manifest(metadata, Path(old_project_id), archived_folder_id)
                    except HTTPException as exc:
                        raise HTTPException(400, "A project manifest in the folder archive is invalid.") from exc
                    except (UnicodeDecodeError, json.JSONDecodeError, TypeError, ValueError) as exc:
                        raise HTTPException(400, "A project manifest in the folder archive is invalid.") from exc

                    base = f"projects/{old_project_id}"
                    sources = [name for name in names if re.fullmatch(rf"{re.escape(base)}/source\.(mp3|wav|flac|m4a|ogg)", name, re.IGNORECASE)]
                    if len(sources) != 1 or archive.getinfo(sources[0]).file_size == 0:
                        raise HTTPException(400, "Each archived project must contain one supported source audio file.")
                    members = [sources[0]]
                    expected_names.add(manifest_name)
                    expected_names.add(sources[0])
                    for stem in metadata["stems"]:
                        member = f"{base}/stems/{STEM_FILES[stem]}"
                        try:
                            stem_entry = archive.getinfo(member)
                        except KeyError as exc:
                            raise HTTPException(400, "Folder archive is missing a project stem.") from exc
                        if stem_entry.file_size == 0:
                            raise HTTPException(400, "Folder archive contains an empty project stem.")
                        members.append(member)
                        expected_names.add(member)
                    imported_projects.append((old_project_id, metadata, members))

                if set(names) != expected_names:
                    raise HTTPException(400, "Folder archive files do not match its project manifests.")
                if measure_tree_bytes(LIBRARY) + unpacked_bytes > MAX_LIBRARY_BYTES:
                    raise StudioError(ErrorCode.DISK, messages=LIBRARY_LIMIT_MESSAGE)
                if shutil.disk_usage(LIBRARY).free < unpacked_bytes + MIN_FREE_DISK_BYTES:
                    raise HTTPException(507, "There is not enough disk space to restore this folder.")

                folder_id = uuid.uuid4().hex
                destination = LIBRARY / folder_id
                folder_staging = LIBRARY / f".folder-import-{folder_id}"
                require_direct_storage_path(folder_staging)
                require_direct_storage_path(destination)
                (folder_staging / "projects").mkdir(parents=True)
                restored = []
                copied_bytes = 0
                expected_audio_bytes = sum(archive.getinfo(member).file_size for _, _, members in imported_projects for member in members)
                for old_project_id, metadata, members in imported_projects:
                    project_id = uuid.uuid4().hex
                    project_destination = folder_staging / "projects" / project_id
                    metadata["id"] = project_id
                    metadata["folderId"] = folder_id
                    metadata["name"], _ = unique_project_name(metadata["name"], folder_staging / "projects")
                    with staged_project(project_destination, "import") as project_staging:
                        for member in members:
                            parts = member.split("/")
                            relative = Path("source" + Path(parts[-1]).suffix.lower()) if "/source." in member else Path("stems") / Path(member).name
                            target = project_staging / relative
                            target.parent.mkdir(parents=True, exist_ok=True)
                            with archive.open(member, "r") as source_stream, target.open("xb") as target_stream:
                                while chunk := source_stream.read(1024 * 1024):
                                    copied_bytes += len(chunk)
                                    if copied_bytes > unpacked_bytes:
                                        raise HTTPException(400, "Folder archive data did not match its declared size.")
                                    target_stream.write(chunk)
                                target_stream.flush()
                                os.fsync(target_stream.fileno())
                        validate_project_manifest(metadata, project_destination, folder_id)
                        write_json_atomic(project_staging / "project.json", metadata, keep_backup=False)
                        os.rename(project_staging, project_destination)
                    restored.append(metadata)
                if copied_bytes != expected_audio_bytes:
                    raise HTTPException(400, "Folder archive audio data did not match its declared size.")

                folder_metadata = {"id": folder_id, "name": folder_name, "createdAt": folder_created}
                write_json_atomic(folder_staging / "folder.json", folder_metadata, keep_backup=False)
                os.rename(folder_staging, destination)
                folder_staging = None
                return {**folder_metadata, "projectCount": len(restored)}
        except (zipfile.BadZipFile, EOFError, zlib.error, NotImplementedError, RuntimeError) as exc:
            raise StudioError(ErrorCode.FILE, status=400, messages=("L’archive du dossier est endommagée ou n’est pas un fichier ZIP.", "The folder archive is damaged or is not a ZIP file.")) from exc
        except OSError as exc:
            raise StudioError(classify_exception(exc), technical="Could not restore the folder archive.") from exc
        finally:
            if folder_staging is not None and is_direct_storage_path(folder_staging) and folder_staging.is_dir():
                shutil.rmtree(folder_staging, ignore_errors=True)

    return await run_in_threadpool(restore_archive)


@router.post("/api/library/folders/{folder_id}/projects/import")
@serialized_cache_operation
async def import_project_archive(folder_id: str, file: UploadFile = File(...)):
    parent = folder_path(folder_id)
    if file.size is not None and file.size > MAX_PROJECT_ARCHIVE_BYTES:
        raise HTTPException(413, "Project archive exceeds the 2 GiB limit.")
    if file.size is not None and shutil.disk_usage(parent).free < file.size + MIN_FREE_DISK_BYTES:
        raise HTTPException(507, "There is not enough free disk space to restore this project.")

    projects_dir = parent / "projects"
    project_id = uuid.uuid4().hex
    destination = projects_dir / project_id

    def restore_archive():
        try:
            file.file.seek(0)
            with zipfile.ZipFile(file.file, "r") as archive:
                entries = archive.infolist()
                if not entries or len(entries) > 8:
                    raise HTTPException(400, "Project archive contains an invalid file list.")
                names = [entry.filename for entry in entries]
                if len(names) != len(set(names)) or any("\\" in name or name.startswith("/") or any(part in {"", ".", ".."} for part in name.split("/")) for name in names):
                    raise HTTPException(400, "Project archive contains unsafe file paths.")
                if any(entry.is_dir() or stat.S_ISLNK((entry.external_attr >> 16) & 0xFFFF) for entry in entries):
                    raise HTTPException(400, "Project archive cannot contain directories or symbolic links.")
                if any(entry.flag_bits & 0x1 for entry in entries):
                    raise HTTPException(400, "Encrypted project archives are not supported.")
                if any(entry.compress_type not in {zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED} for entry in entries):
                    raise HTTPException(400, "Project archive uses an unsupported compression method.")
                if any(entry.file_size < 0 or entry.file_size > MAX_PROJECT_ARCHIVE_BYTES for entry in entries) or sum(entry.file_size for entry in entries) > MAX_PROJECT_ARCHIVE_BYTES:
                    raise HTTPException(413, "Unpacked project archive exceeds the 2 GiB limit.")
                manifest_info = next((entry for entry in entries if entry.filename == "project.json"), None)
                if not manifest_info or manifest_info.file_size > MAX_MANIFEST_BYTES:
                    raise HTTPException(400, "Project archive has no valid project manifest.")
                try:
                    metadata = json.loads(archive.read(manifest_info).decode("utf-8"))
                    if not isinstance(metadata, dict):
                        raise ValueError("Manifest root must be a JSON object")
                    metadata.pop("markers", None)
                    validate_project_manifest(metadata, Path(str(metadata.get("id", ""))), metadata.get("folderId"))
                except HTTPException as exc:
                    raise HTTPException(400, "Project archive manifest is invalid.") from exc
                except (UnicodeDecodeError, json.JSONDecodeError, TypeError, ValueError) as exc:
                    raise HTTPException(400, "Project archive manifest is invalid.") from exc

                source_entries = [entry for entry in entries if re.fullmatch(r"source\.(mp3|wav|flac|m4a|ogg)", entry.filename, flags=re.IGNORECASE)]
                if len(source_entries) != 1:
                    raise HTTPException(400, "Project archive must contain exactly one supported source audio file.")
                if source_entries[0].file_size == 0:
                    raise HTTPException(400, "Project archive source audio file is empty.")
                expected = {"project.json", source_entries[0].filename}
                expected.update(f"stems/{STEM_FILES[name]}" for name in metadata["stems"])
                if set(names) != expected:
                    raise HTTPException(400, "Project archive files do not match the project stem list.")
                if any(archive.getinfo(name).file_size == 0 for name in expected - {"project.json"}):
                    raise HTTPException(400, "Project archive contains an empty audio file.")

                metadata["id"] = project_id
                metadata["folderId"] = folder_id
                metadata["schemaVersion"] = 1
                metadata["name"], renamed = unique_project_name(metadata["name"], projects_dir)
                now = datetime.now(timezone.utc).isoformat()
                metadata["createdAt"] = now
                metadata["updatedAt"] = now
                validate_project_manifest(metadata, Path(project_id), folder_id)

                free_bytes = shutil.disk_usage(parent).free
                unpacked_bytes = sum(entry.file_size for entry in entries)
                if measure_tree_bytes(LIBRARY) + unpacked_bytes > MAX_LIBRARY_BYTES:
                    raise StudioError(ErrorCode.DISK, messages=LIBRARY_LIMIT_MESSAGE)
                if free_bytes < unpacked_bytes + MIN_FREE_DISK_BYTES:
                    raise HTTPException(507, "There is not enough free disk space to restore this project.")

                with staged_project(destination, "import") as staging:
                    copied_bytes = 0
                    for member in expected - {"project.json"}:
                        entry = archive.getinfo(member)
                        target = staging / Path(member)
                        target.parent.mkdir(parents=True, exist_ok=True)
                        with archive.open(entry, "r") as source_stream, target.open("xb") as target_stream:
                            while chunk := source_stream.read(1024 * 1024):
                                copied_bytes += len(chunk)
                                if copied_bytes > MAX_PROJECT_ARCHIVE_BYTES:
                                    raise HTTPException(413, "Unpacked project archive exceeds the 2 GiB limit.")
                                target_stream.write(chunk)
                            target_stream.flush()
                            os.fsync(target_stream.fileno())
                    publish_project(staging, destination, metadata)
                return {**metadata, "renamed": renamed}
        except (zipfile.BadZipFile, EOFError, zlib.error, NotImplementedError, RuntimeError) as exc:
            raise StudioError(ErrorCode.FILE, status=400, messages=("L’archive est endommagée ou n’est pas un fichier ZIP.", "The archive is damaged or is not a ZIP file.")) from exc
        except OSError as exc:
            raise StudioError(classify_exception(exc), technical="Could not restore the project archive.") from exc

    return await run_in_threadpool(restore_archive)


@router.get("/api/library/projects/{project_id}")
def load_project(project_id: str):
    path = project_path(project_id)
    metadata = read_project_metadata(path / "project.json")
    metadata["audio"] = {name: f"/api/library/projects/{project_id}/{name}" for name in metadata.get("stems", [])}
    try:
        stems = {name: path / "stems" / STEM_FILES[name] for name in metadata["stems"]}
        if any(not is_storage_file(stem) for stem in stems.values()):
            raise FileNotFoundError("One or more saved tracks are missing or redirected.")
        stem_sizes = {name: stem.stat().st_size for name, stem in stems.items()}
        metadata["stemDecodedBytes"] = {name: size * 2 for name, size in stem_sizes.items()}
        metadata["stemFileBytes"] = stem_sizes
    except OSError as exc:
        code = ErrorCode.FILE if isinstance(exc, FileNotFoundError) else classify_exception(exc)
        raise StudioError(code, status=500 if code == ErrorCode.FILE else None,
                          messages=MISSING_AUDIO_MESSAGE if code == ErrorCode.FILE else None) from exc
    return metadata


@router.patch("/api/library/projects/{project_id}")
def rename_project(project_id: str, payload: dict):
    path = project_path(project_id)
    metadata = read_project_metadata(path / "project.json")
    name = str(payload.get("name", "")).strip()
    if not name or len(name) > 120:
        raise StudioError(ErrorCode.INVALID_REQUEST, messages=PROJECT_NAME_MESSAGE)
    metadata["name"] = name
    metadata["updatedAt"] = datetime.now(timezone.utc).isoformat()
    write_json_atomic(path / "project.json", metadata)
    return metadata


@router.post("/api/library/projects/{project_id}/duplicate")
@serialized_cache_operation
async def duplicate_project(project_id: str, payload: dict | None = None):
    """Copy all project audio and mixer state into a new durable session."""
    source_dir = project_path(project_id)
    metadata = read_project_metadata(source_dir / "project.json")
    size = measure_tree_bytes(source_dir)
    if measure_tree_bytes(LIBRARY) + size > MAX_LIBRARY_BYTES:
        raise StudioError(ErrorCode.DISK, messages=LIBRARY_LIMIT_MESSAGE)
    if shutil.disk_usage(source_dir).free < size + MIN_FREE_DISK_BYTES:
        raise HTTPException(507, "There is not enough free disk space to duplicate this project.")
    folder_id = metadata["folderId"]
    projects_dir = source_dir.parent
    duplicate_id = uuid.uuid4().hex
    destination = projects_dir / duplicate_id
    title = str((payload or {}).get("name") or f"{metadata['name']} (copie)").strip()
    if not title or len(title) > 120:
        raise StudioError(ErrorCode.INVALID_REQUEST, messages=PROJECT_NAME_MESSAGE)
    title, _ = unique_project_name(title, projects_dir)
    source, stems = project_audio(source_dir, metadata["stems"])
    with staged_project(destination, "save") as staging:
        await run_in_threadpool(copy_project_audio, source, stems, staging)
        now = datetime.now(timezone.utc).isoformat()
        duplicate = {**metadata, "id": duplicate_id, "folderId": folder_id, "name": title, "createdAt": now, "updatedAt": now}
        await run_in_threadpool(publish_project, staging, destination, duplicate)
        return {**duplicate, "sizeBytes": size}


@router.put("/api/library/projects/{project_id}")
@serialized_cache_operation
async def update_project(project_id: str, payload: dict):
    payload = strip_transient_automation_fields(payload)
    path = project_path(project_id)
    metadata = read_project_metadata(path / "project.json")
    name = str(payload.get("name", metadata.get("name", ""))).strip()
    if not name or len(name) > 120:
        raise StudioError(ErrorCode.INVALID_REQUEST, messages=PROJECT_NAME_MESSAGE)
    replacement_job_id = payload.get("jobId")
    replacement = None
    if replacement_job_id is not None:
        if not isinstance(replacement_job_id, str) or not safe_id(replacement_job_id):
            raise StudioError(ErrorCode.INVALID_REQUEST, technical="Invalid replacement separation identifier.")
        replacement_record = job_registry.get(replacement_job_id)
        source = replacement_record.source if replacement_record and replacement_record.source else job_sources.get(replacement_job_id)
        stem_directory = replacement_record.stems if replacement_record and replacement_record.stems else job_stems.get(replacement_job_id)
        if not source or not is_storage_file(source) or not stem_directory or not is_direct_storage_path(stem_directory):
            raise StudioError(ErrorCode.FILE, status=404, messages=MISSING_AUDIO_MESSAGE)
        replacement_mode = (
            "simple" if is_storage_file(stem_directory / STEM_FILES["accompaniment"])
            else "six_stems" if all(is_storage_file(stem_directory / STEM_FILES[name]) for name in ("guitar", "piano"))
            else "detailed"
        )
        if replacement_mode != metadata["mode"]:
            raise StudioError(ErrorCode.CONFLICT, messages=(
                "La retouche ne correspond pas au type de séparation de ce projet.",
                "The refinement does not match this project's separation mode.",
            ))
        available = {
            "simple": ["vocals", "accompaniment"],
            "detailed": ["vocals", "drums", "bass", "other"],
            "six_stems": ["vocals", "drums", "bass", "guitar", "piano", "other"],
        }[replacement_mode]
        replacement_stems = [stem_directory / STEM_FILES[stem] for stem in available]
        if any(not is_storage_file(stem) or stem.stat().st_size == 0 for stem in replacement_stems):
            raise StudioError(ErrorCode.FILE, status=404, messages=MISSING_AUDIO_MESSAGE)
        replacement = (replacement_stems, available)
    state = {
        "settings": payload.get("settings", metadata.get("settings", {})),
        "effects": payload.get("effects", metadata.get("effects", {})),
        "automation": payload.get("automation", metadata.get("automation", {})),
        "smoothing": payload.get("smoothing", metadata.get("smoothing", {})),
        "transform": validate_mix_transform(payload.get("transform", metadata.get("transform", {}))),
    }
    validate_project_state({key: state[key] for key in ("settings", "effects", "automation", "smoothing")})
    updated_at = datetime.now(timezone.utc).isoformat()
    if replacement:
        replacement_stems, available = replacement
        original_source, _ = project_audio(path, metadata["stems"])
        old_size = measure_tree_bytes(path)
        replacement_size = original_source.stat().st_size + sum(stem.stat().st_size for stem in replacement_stems)
        if measure_tree_bytes(LIBRARY) - old_size + replacement_size > MAX_LIBRARY_BYTES:
            raise StudioError(ErrorCode.DISK, messages=LIBRARY_LIMIT_MESSAGE)
        if shutil.disk_usage(path.parent).free < replacement_size + MIN_FREE_DISK_BYTES:
            raise HTTPException(507, "There is not enough free disk space to replace these project tracks.")
        replacement_engine = payload.get("engine", metadata["engine"] if metadata["mode"] == "six_stems" else "htdemucs_ft")
        if not isinstance(replacement_engine, str) or replacement_engine not in SUPPORTED_ENGINES:
            raise HTTPException(400, "Project separation settings are invalid.")
        replacement_metadata = {
            **metadata, "name": name, "stems": available,
            "engine": normalize_engine(replacement_engine),
            **state, "schemaVersion": 1, "updatedAt": updated_at,
        }
        try:
            with staged_project(path, "update") as staging:
                await run_in_threadpool(copy_project_audio, original_source, replacement_stems, staging)
                write_json_atomic(staging / "project.json", replacement_metadata, keep_backup=False)
                project_audio(staging, available)
                await run_in_threadpool(replace_project_directory, staging, path)
        except OSError as exc:
            raise StudioError(classify_exception(exc), technical="Could not replace the project's separated tracks.") from exc
        metadata = replacement_metadata
    else:
        metadata["name"] = name
        metadata.update(state)
        metadata["schemaVersion"] = 1
        metadata["updatedAt"] = updated_at
        write_json_atomic(path / "project.json", metadata)
    return metadata


@router.delete("/api/library/projects/{project_id}")
@serialized_cache_operation
async def delete_project(project_id: str, payload: dict):
    path = project_path(project_id)
    metadata = read_project_manifest(path)
    if payload.get("confirmation") != metadata["name"]:
        raise StudioError(ErrorCode.CONFLICT, messages=("Saisissez le nom exact du projet pour confirmer sa suppression.", "Type the exact project name to confirm deletion."))
    await run_in_threadpool(remove_direct_child_directory, path.parent, path)
    return {"deleted": True}


@router.get("/api/library/projects/{project_id}/{stem}")
def saved_stem(project_id: str, stem: str):
    if stem not in {"vocals", "accompaniment", "drums", "bass", "guitar", "piano", "other"}:
        raise HTTPException(404, "Track not found.")
    filename = "no_vocals.wav" if stem == "accompaniment" else f"{stem}.wav"
    path = project_path(project_id) / "stems" / filename
    if not is_storage_file(path):
        raise HTTPException(404, "Track not found.")
    return FileResponse(path, media_type="audio/wav", filename=f"{stem}.wav")


