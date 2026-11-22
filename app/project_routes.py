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
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask
from starlette.concurrency import run_in_threadpool

from .config import (
    ALLOWED, LIBRARY, MAX_LIBRARY_BYTES, MAX_MANIFEST_BYTES, MAX_PROJECT_ARCHIVE_BYTES, MIN_FREE_DISK_BYTES,
    JOBS, UPLOADS,
)
from .errors import ErrorCode, StudioError, classify_exception
from .state import job_sources, job_stems
from .runtime import measure_tree_bytes, remove_temp_file, serialized_cache_operation

from .project_store import (
    folder_path, project_path, read_json,
    validate_folder_manifest, validate_project_manifest, validate_project_state, validate_mix_transform,
    strip_transient_automation_fields, write_json_atomic,
)
from .separation_engines import SUPPORTED_ENGINES, normalize_engine

router = APIRouter()
project_recovery_status = {"restored": 0, "discarded": 0}
LIBRARY_LIMIT_MESSAGE = (
    "Cette opération dépasserait la limite de 20 Gio de la bibliothèque. Exportez des projets pour libérer de la place avant de réessayer.",
    "This operation would exceed the 20 GiB library limit. Archive projects and free up space before trying again.",
)
FOLDER_NAME_MESSAGE = ("Saisissez un nom de dossier de 1 à 80 caractères.", "Enter a folder name between 1 and 80 characters.")
PROJECT_NAME_MESSAGE = ("Saisissez un nom de projet de 1 à 120 caractères.", "Enter a project name between 1 and 120 characters.")
MISSING_AUDIO_MESSAGE = ("Des pistes de ce projet sont introuvables. Restaurez une archive ou relancez la séparation.", "Some of the project's tracks are missing. Restore an archive or separate the track again.")


def read_project_metadata(path: Path) -> dict:
    metadata = read_json(path)
    metadata.pop("markers", None)  # Ignore metadata from older versions of the timeline.
    return metadata


def recover_interrupted_project_writes() -> tuple[int, int]:
    """Promote complete staged saves and remove only incomplete staging folders."""
    recovered = discarded = 0
    stem_files = {"vocals": "vocals.wav", "accompaniment": "no_vocals.wav", "drums": "drums.wav", "bass": "bass.wav", "other": "other.wav"}
    for folder_dir in LIBRARY.iterdir():
        if folder_dir.is_symlink() or not folder_dir.is_dir():
            continue
        try:
            folder = read_json(folder_dir / "folder.json")
            validate_folder_manifest(folder, folder_dir)
        except (OSError, HTTPException):
            continue
        projects_dir = folder_dir / "projects"
        if not projects_dir.is_dir() or projects_dir.is_symlink():
            continue
        for staging in projects_dir.iterdir():
            if staging.is_symlink() or not staging.is_dir() or not staging.name.startswith((".save-", ".import-")):
                continue
            try:
                metadata = read_json(staging / "project.json")
                project_id = metadata.get("id", "")
                validate_project_manifest(metadata, Path(project_id), folder["id"])
                source_files = [path for path in staging.glob("source.*") if path.suffix.lower() in ALLOWED and path.is_file()]
                if len(source_files) != 1 or source_files[0].stat().st_size == 0:
                    raise ValueError("staged source file is missing")
                if any(not (staging / "stems" / stem_files[name]).is_file() or (staging / "stems" / stem_files[name]).stat().st_size == 0 for name in metadata["stems"]):
                    raise ValueError("staged audio track is missing")
                destination = projects_dir / project_id
                if destination.exists():
                    shutil.rmtree(staging)
                    discarded += 1
                else:
                    os.replace(staging, destination)
                    recovered += 1
            except (OSError, ValueError, HTTPException, KeyError, TypeError):
                shutil.rmtree(staging, ignore_errors=True)
                discarded += 1
    return recovered, discarded


def unique_project_name(name: str, projects_dir: Path) -> tuple[str, bool]:
    """Keep imported project names unique within their destination folder."""
    existing_names = set()
    for project_dir in projects_dir.iterdir():
        if project_dir.is_symlink() or not project_dir.is_dir():
            continue
        try:
            project = read_json(project_dir / "project.json")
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
    for path in LIBRARY.iterdir():
        manifest = path / "folder.json"
        if not path.is_dir() or not manifest.is_file():
            continue
        try:
            folder = read_json(manifest)
            validate_folder_manifest(folder, path)
        except HTTPException:
            warnings.append({"kind": "folder", "id": path.name})
            continue
        projects = []
        folder_bytes = 0
        for project_dir in (path / "projects").glob("*/"):
            metadata = project_dir / "project.json"
            if metadata.is_file():
                try:
                    project = read_project_metadata(metadata)
                    validate_project_manifest(project, project_dir, folder["id"])
                    files = {"vocals": "vocals.wav", "accompaniment": "no_vocals.wav", "drums": "drums.wav", "bass": "bass.wav", "other": "other.wav"}
                    if any(not (project_dir / "stems" / files[name]).is_file() for name in project["stems"]):
                        raise HTTPException(500, "Project audio files are missing.")
                    project["sizeBytes"] = measure_tree_bytes(project_dir)
                    folder_bytes += project["sizeBytes"]
                    projects.append(project)
                except HTTPException:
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
    folder = read_json(path / "folder.json")
    folder["name"] = name
    write_json_atomic(path / "folder.json", folder)
    return folder


@router.delete("/api/library/folders/{folder_id}")
@serialized_cache_operation
async def delete_folder(folder_id: str, payload: dict):
    path = folder_path(folder_id)
    folder = read_json(path / "folder.json")
    if payload.get("confirmation") != folder["name"]:
        raise StudioError(ErrorCode.CONFLICT, messages=("Saisissez le nom exact du dossier pour confirmer sa suppression.", "Type the exact folder name to confirm deletion."))
    await run_in_threadpool(shutil.rmtree, path)
    return {"deleted": True}


@router.post("/api/library/folders/{folder_id}/projects")
@serialized_cache_operation
async def save_project(folder_id: str, payload: dict):
    payload = strip_transient_automation_fields(payload)
    parent = folder_path(folder_id)
    job_id = str(payload.get("jobId", ""))
    source = job_sources.get(job_id)
    stems = job_stems.get(job_id)
    if not source or not source.is_file() or not stems or not stems.is_dir():
        raise StudioError(ErrorCode.FILE, status=404, messages=("La séparation n’est plus disponible. Relancez-la avant d’enregistrer.", "The separation is unavailable. Separate the track again before saving."))
    title = str(payload.get("name", "")).strip()
    if not title or len(title) > 120:
        raise StudioError(ErrorCode.INVALID_REQUEST, messages=PROJECT_NAME_MESSAGE)
    mode = payload.get("mode", "simple")
    engine = payload.get("engine", "fast")
    if not isinstance(mode, str) or mode not in {"simple", "detailed"} or not isinstance(engine, str) or engine not in SUPPORTED_ENGINES:
        raise HTTPException(400, "Project separation settings are invalid.")
    engine = normalize_engine(engine)
    source_name = str(payload.get("sourceName", source.name))
    if len(source_name) > 1024:
        raise HTTPException(400, "Project source filename is too long.")
    validate_project_state(payload)
    transform = validate_mix_transform(payload.get("transform", {}))
    available = ["vocals", "accompaniment"] if mode == "simple" else ["vocals", "drums", "bass", "other"]
    files = {"vocals": "vocals.wav", "accompaniment": "no_vocals.wav", "drums": "drums.wav", "bass": "bass.wav", "other": "other.wav"}
    if any(not (stems / files[name]).is_file() for name in available):
        raise StudioError(ErrorCode.FILE, status=404, messages=MISSING_AUDIO_MESSAGE)
    project_bytes = source.stat().st_size + sum((stems / files[name]).stat().st_size for name in available)
    library_bytes = measure_tree_bytes(LIBRARY)
    if library_bytes + project_bytes > MAX_LIBRARY_BYTES:
        raise StudioError(ErrorCode.DISK, messages=LIBRARY_LIMIT_MESSAGE)
    if shutil.disk_usage(parent).free < project_bytes + MIN_FREE_DISK_BYTES:
        raise HTTPException(507, "There is not enough free disk space to save this project.")
    project_id = uuid.uuid4().hex
    projects_dir = parent / "projects"
    destination = projects_dir / project_id
    staging = projects_dir / f".save-{project_id}"
    try:
        def copy_project_audio():
            (staging / "stems").mkdir(parents=True)
            shutil.copy2(source, staging / f"source{source.suffix.lower()}")
            for name in available:
                shutil.copy2(stems / files[name], staging / "stems" / files[name])
        await run_in_threadpool(copy_project_audio)
        now = datetime.now(timezone.utc).isoformat()
        metadata = {"schemaVersion": 1, "id": project_id, "folderId": folder_id, "name": title, "sourceName": source_name, "mode": mode, "engine": engine, "stems": available, "settings": payload.get("settings", {}), "automation": payload.get("automation", {}), "effects": payload.get("effects", {}), "transform": transform, "createdAt": now, "updatedAt": now}
        validate_project_manifest(metadata, Path(project_id), folder_id)
        write_json_atomic(staging / "project.json", metadata)
        os.replace(staging, destination)
    except OSError as exc:
        await run_in_threadpool(shutil.rmtree, staging, ignore_errors=True)
        raise StudioError(classify_exception(exc), technical="Could not save the local project.") from exc
    except BaseException:
        await run_in_threadpool(shutil.rmtree, staging, ignore_errors=True)
        raise
    return metadata


@router.get("/api/library/projects/{project_id}/archive")
def export_project_archive(project_id: str):
    project_dir = project_path(project_id)
    metadata = read_project_metadata(project_dir / "project.json")
    manifest = json.dumps(metadata, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    source_files = [path for path in project_dir.glob("source.*") if path.suffix.lower() in ALLOWED and path.is_file()]
    if len(source_files) != 1:
        raise HTTPException(500, "The saved project source file is missing or ambiguous.")
    stem_files = {"vocals": "vocals.wav", "accompaniment": "no_vocals.wav", "drums": "drums.wav", "bass": "bass.wav", "other": "other.wav"}
    files = [(source_files[0], source_files[0].name)]
    files.extend((project_dir / "stems" / stem_files[name], f"stems/{stem_files[name]}") for name in metadata.get("stems", []))
    if any(not path.is_file() for path, _ in files):
        raise StudioError(ErrorCode.FILE, status=500, messages=MISSING_AUDIO_MESSAGE)
    archive_size = len(manifest) + sum(path.stat().st_size for path, _ in files)
    if archive_size > MAX_PROJECT_ARCHIVE_BYTES:
        raise HTTPException(413, "This project is too large to export as one archive.")
    if shutil.disk_usage(tempfile.gettempdir()).free < archive_size + MIN_FREE_DISK_BYTES:
        raise HTTPException(507, "There is not enough temporary disk space to export this project.")

    archive_path = Path(tempfile.gettempdir()) / f"audiosplit-project-{uuid.uuid4().hex}.zip"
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
    staging = projects_dir / f".import-{project_id}"
    stem_names = {"vocals": "vocals.wav", "accompaniment": "no_vocals.wav", "drums": "drums.wav", "bass": "bass.wav", "other": "other.wav"}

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
                expected.update(f"stems/{stem_names[name]}" for name in metadata["stems"])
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

                staging.mkdir()
                copied_bytes = 0
                for member in expected - {"project.json"}:
                    entry = archive.getinfo(member)
                    relative = Path(member)
                    target = staging / relative
                    target.parent.mkdir(parents=True, exist_ok=True)
                    with archive.open(entry, "r") as source_stream, target.open("wb") as target_stream:
                        while chunk := source_stream.read(1024 * 1024):
                            copied_bytes += len(chunk)
                            if copied_bytes > MAX_PROJECT_ARCHIVE_BYTES:
                                raise HTTPException(413, "Unpacked project archive exceeds the 2 GiB limit.")
                            target_stream.write(chunk)
                write_json_atomic(staging / "project.json", metadata)
                validate_project_manifest(metadata, Path(project_id), folder_id)
                os.replace(staging, destination)
                return {**metadata, "renamed": renamed}
        except (zipfile.BadZipFile, EOFError, zlib.error, NotImplementedError, RuntimeError) as exc:
            raise StudioError(ErrorCode.FILE, status=400, messages=("L’archive est endommagée ou n’est pas un fichier ZIP.", "The archive is damaged or is not a ZIP file.")) from exc
        except OSError as exc:
            raise StudioError(classify_exception(exc), technical="Could not restore the project archive.") from exc
        finally:
            shutil.rmtree(staging, ignore_errors=True)

    return await run_in_threadpool(restore_archive)


@router.get("/api/library/projects/{project_id}")
def load_project(project_id: str):
    path = project_path(project_id)
    metadata = read_project_metadata(path / "project.json")
    metadata["audio"] = {name: f"/api/library/projects/{project_id}/{name}" for name in metadata.get("stems", [])}
    files = {"vocals": "vocals.wav", "accompaniment": "no_vocals.wav", "drums": "drums.wav", "bass": "bass.wav", "other": "other.wav"}
    try:
        stem_sizes = {name: (path / "stems" / files[name]).stat().st_size for name in metadata.get("stems", [])}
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
    staging = projects_dir / f".save-{duplicate_id}"
    destination = projects_dir / duplicate_id
    title = str((payload or {}).get("name") or f"{metadata['name']} (copie)").strip()
    if not title or len(title) > 120:
        raise StudioError(ErrorCode.INVALID_REQUEST, messages=PROJECT_NAME_MESSAGE)
    title, _ = unique_project_name(title, projects_dir)
    try:
        if any(path.is_symlink() for path in source_dir.rglob("*")):
            raise HTTPException(400, "Projects containing symbolic links cannot be duplicated.")
        await run_in_threadpool(shutil.copytree, source_dir, staging)
        now = datetime.now(timezone.utc).isoformat()
        duplicate = {**metadata, "id": duplicate_id, "folderId": folder_id, "name": title, "createdAt": now, "updatedAt": now}
        validate_project_manifest(duplicate, Path(duplicate_id), folder_id)
        write_json_atomic(staging / "project.json", duplicate, keep_backup=False)
        os.replace(staging, destination)
        return {**duplicate, "sizeBytes": size}
    except BaseException:
        await run_in_threadpool(shutil.rmtree, staging, ignore_errors=True)
        raise


@router.put("/api/library/projects/{project_id}")
def update_project(project_id: str, payload: dict):
    payload = strip_transient_automation_fields(payload)
    path = project_path(project_id)
    metadata = read_project_metadata(path / "project.json")
    name = str(payload.get("name", metadata.get("name", ""))).strip()
    if not name or len(name) > 120:
        raise StudioError(ErrorCode.INVALID_REQUEST, messages=PROJECT_NAME_MESSAGE)
    state = {
        "settings": payload.get("settings", metadata.get("settings", {})),
        "effects": payload.get("effects", metadata.get("effects", {})),
        "automation": payload.get("automation", metadata.get("automation", {})),
        "transform": validate_mix_transform(payload.get("transform", metadata.get("transform", {}))),
    }
    validate_project_state({key: state[key] for key in ("settings", "effects", "automation")})
    metadata["name"] = name
    metadata.update(state)
    metadata["schemaVersion"] = 1
    metadata["updatedAt"] = datetime.now(timezone.utc).isoformat()
    write_json_atomic(path / "project.json", metadata)
    return metadata


@router.delete("/api/library/projects/{project_id}")
@serialized_cache_operation
async def delete_project(project_id: str, payload: dict):
    path = project_path(project_id)
    metadata = read_json(path / "project.json")
    if payload.get("confirmation") != metadata["name"]:
        raise StudioError(ErrorCode.CONFLICT, messages=("Saisissez le nom exact du projet pour confirmer sa suppression.", "Type the exact project name to confirm deletion."))
    await run_in_threadpool(shutil.rmtree, path)
    return {"deleted": True}


@router.get("/api/library/projects/{project_id}/{stem}")
def saved_stem(project_id: str, stem: str):
    if stem not in {"vocals", "accompaniment", "drums", "bass", "other"}:
        raise HTTPException(404, "Track not found.")
    filename = "no_vocals.wav" if stem == "accompaniment" else f"{stem}.wav"
    path = project_path(project_id) / "stems" / filename
    if not path.is_file():
        raise HTTPException(404, "Track not found.")
    return FileResponse(path, media_type="audio/wav", filename=f"{stem}.wav")


