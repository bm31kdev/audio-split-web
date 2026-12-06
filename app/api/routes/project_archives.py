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

from ...config import (
    LIBRARY, MAX_LIBRARY_BYTES, MAX_MANIFEST_BYTES, MAX_PROJECT_ARCHIVE_BYTES, MIN_FREE_DISK_BYTES,
)
from ...errors import ErrorCode, StudioError, classify_exception
from ...services.project_store import (
    folder_path, is_direct_storage_path, project_path, read_folder_manifest, require_direct_storage_path,
    safe_id, validate_project_manifest, write_json_atomic,
)
from ...services.runtime import measure_tree_bytes, remove_temp_file, serialized_cache_operation
from ...services.project_files import (
    LIBRARY_LIMIT_MESSAGE, STEM_FILES, project_audio, publish_project,
    read_project_metadata, staged_project, unique_project_name,
)

router = APIRouter()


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
