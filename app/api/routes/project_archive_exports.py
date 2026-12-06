from __future__ import annotations

import json
import shutil
import tempfile
import zipfile
from pathlib import Path

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask

from ...config import MAX_LIBRARY_BYTES, MAX_PROJECT_ARCHIVE_BYTES, MIN_FREE_DISK_BYTES
from ...errors import ErrorCode, StudioError
from ...services.project_store import (
    folder_path, is_direct_storage_path, project_path, read_folder_manifest, require_direct_storage_path,
    safe_id,
)
from ...services.runtime import remove_temp_file
from .projects import project_audio, read_project_metadata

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
