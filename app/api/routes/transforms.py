from __future__ import annotations

import math
import hashlib
import json
import os
import shutil
import subprocess
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse
from starlette.concurrency import run_in_threadpool

from ...config import JOBS, MIN_FREE_DISK_BYTES, MAX_DECODED_STEM_BYTES
from ...errors import ErrorCode, StudioError, classify_tool_failure, with_message
from ...services.project_store import (
    is_direct_storage_path, is_storage_file, project_path, read_json,
    remove_direct_child_directory, require_direct_storage_path, safe_id,
)
from ...services.runtime import find_ffmpeg, serialized_cache_operation
from ...services.state import job_stems, job_registry

router = APIRouter()
TRANSFORM_ROOT = JOBS / "transforms"
STEM_FILES = {"vocals": "vocals.wav", "accompaniment": "no_vocals.wav", "drums": "drums.wav", "bass": "bass.wav", "guitar": "guitar.wav", "piano": "piano.wav", "other": "other.wav"}
MAX_OUTPUT_BYTES = MAX_DECODED_STEM_BYTES
MAX_TRANSFORM_CACHE_BYTES = 3 * 1024**3
progress_lock = threading.Lock()
transform_progress: dict[str, dict] = {}


def set_progress(request_id: str, *, status: str, completed: int, total: int, current: str = "") -> None:
    with progress_lock:
        if len(transform_progress) >= 128 and request_id not in transform_progress:
            oldest = min(transform_progress, key=lambda key: transform_progress[key].get("updated", 0))
            transform_progress.pop(oldest, None)
        transform_progress[request_id] = {"status": status, "completed": completed, "total": total, "current": current, "updated": time.time()}


def transform_cache_id(source_kind: str, source_id: str, source_dir: Path, names: list[str], tempo: float, pitch: float, pitch_targets: list[str] | None = None) -> str:
    files = []
    for name in names:
        path = source_dir / STEM_FILES[name]
        info = path.stat()
        files.append((STEM_FILES[name], info.st_size, info.st_mtime_ns))
    signature = json.dumps((source_kind, source_id, files, round(tempo, 7), round(pitch, 7), sorted(names if pitch_targets is None else pitch_targets)), separators=(",", ":"))
    return hashlib.sha256(signature.encode("utf-8")).hexdigest()[:32]


def prune_transform_cache(required_bytes: int, keep_id: str | None = None) -> None:
    require_direct_storage_path(JOBS)
    require_direct_storage_path(TRANSFORM_ROOT)
    TRANSFORM_ROOT.mkdir(parents=True, exist_ok=True)
    directories = [
        path for path in TRANSFORM_ROOT.iterdir()
        if safe_id(path.name) and is_direct_storage_path(path) and path.is_dir()
    ]
    total = sum(_transform_directory_size(path) for path in directories)
    if total + required_bytes <= MAX_TRANSFORM_CACHE_BYTES:
        return
    directories.sort(key=lambda path: path.stat().st_mtime)
    for path in directories:
        if path.name == keep_id:
            continue
        size = _transform_directory_size(path)
        if not remove_direct_child_directory(TRANSFORM_ROOT, path):
            continue
        total -= size
        if total + required_bytes <= MAX_TRANSFORM_CACHE_BYTES:
            break


def _transform_directory_size(directory: Path) -> int:
    total = 0
    if not is_direct_storage_path(directory):
        return total
    for parent, directories, filenames in os.walk(directory):
        current = Path(parent)
        directories[:] = [
            name for name in directories
            if is_direct_storage_path(current / name)
        ]
        for name in filenames:
            path = current / name
            if is_storage_file(path):
                try:
                    total += path.stat().st_size
                except OSError:
                    continue
    return total


def resolve_source(payload: dict, language: str) -> tuple[str, Path, list[str]]:
    job_id, project_id = payload.get("jobId"), payload.get("projectId")
    if isinstance(job_id, str) and safe_id(job_id):
        artifacts = job_registry.get_job_artifacts(job_id)
        stem_dir = artifacts[1] if artifacts else job_stems.get(job_id)
        if stem_dir and is_direct_storage_path(stem_dir) and stem_dir.is_dir():
            names = [name for name in STEM_FILES if is_storage_file(stem_dir / STEM_FILES[name])]
            if names:
                return "job", stem_dir, names
    if isinstance(project_id, str) and safe_id(project_id):
        directory = project_path(project_id)
        project = read_json(directory / "project.json")
        stem_dir = directory / "stems"
        names = [name for name in project.get("stems", []) if name in STEM_FILES and is_storage_file(stem_dir / STEM_FILES[name])]
        if names:
            return "project", stem_dir, names
    raise with_message(ErrorCode.FILE, language, "Les pistes d’origine ne sont plus disponibles. Rouvrez le projet ou relancez la séparation.", "Original stems are unavailable. Reopen the project or separate the track again.", status=404)


def render_stems(executable: str, source_dir: Path, names: list[str], output_dir: Path, tempo: float, pitch: float, pitch_targets: list[str], language: str, request_id: str) -> dict:
    require_direct_storage_path(output_dir.parent)
    require_direct_storage_path(output_dir)
    output_dir.mkdir(parents=True, exist_ok=False)

    def render_one(name: str) -> tuple[str, int]:
        source = source_dir / STEM_FILES[name]
        target = output_dir / STEM_FILES[name]
        stem_pitch = pitch if name in pitch_targets else 1.0
        filter_value = f"rubberband=tempo={tempo:.8f}:pitch={stem_pitch:.8f}"
        try:
            result = subprocess.run(
                [executable, "-hide_banner", "-loglevel", "error", "-y", "-threads", "1", "-i", str(source), "-vn", "-af", filter_value, "-c:a", "pcm_s16le", "-threads", "1", str(target)],
                capture_output=True, text=True, timeout=1800, check=False,
            )
        except subprocess.TimeoutExpired as exc:
            raise StudioError(ErrorCode.TIMEOUT, language=language) from exc
        except FileNotFoundError as exc:
            raise StudioError(ErrorCode.ENGINE, language=language) from exc
        if result.returncode != 0 or not is_storage_file(target) or target.stat().st_size == 0:
            detail = result.stderr or "Output track is missing or empty."
            raise StudioError(classify_tool_failure(detail, ErrorCode.UNEXPECTED), language=language,
                              technical=f"FFmpeg failed to render {name} (exit {result.returncode}).\n{detail}")
        return name, target.stat().st_size

    try:
        produced: dict[str, int] = {}
        workers = min(2, len(names))
        with ThreadPoolExecutor(max_workers=workers, thread_name_prefix="audiosplit-rubberband") as pool:
            futures = [pool.submit(render_one, name) for name in names]
            for future in as_completed(futures):
                name, size = future.result()
                produced[name] = size
                if sum(produced.values()) > MAX_OUTPUT_BYTES:
                    raise StudioError(ErrorCode.MEMORY, language=language, status=413)
                set_progress(request_id, status="rendering", completed=len(produced), total=len(names), current=name)
        return produced
    except BaseException:
        if is_direct_storage_path(output_dir):
            remove_direct_child_directory(output_dir.parent, output_dir)
        raise


@router.post("/api/transforms")
@serialized_cache_operation
async def create_transform(payload: dict):
    if not isinstance(payload, dict):
        raise HTTPException(400, "Transform request must be a JSON object.")
    language = "en" if isinstance(payload, dict) and payload.get("language") == "en" else "fr"
    tempo = payload.get("tempoRatio", 1)
    semitones = payload.get("pitchSemitones", 0)
    try:
        if isinstance(tempo, bool) or isinstance(semitones, bool):
            raise ValueError
        tempo, semitones = float(tempo), float(semitones)
    except (TypeError, ValueError, OverflowError):
        raise with_message(ErrorCode.INVALID_REQUEST, language, "Le tempo et la transposition doivent être numériques.", "Tempo and pitch settings must be numbers.") from None
    if not math.isfinite(tempo) or not 0.5 <= tempo <= 2:
        raise with_message(ErrorCode.INVALID_REQUEST, language, "Le tempo cible doit rester entre 50 % et 200 % du tempo d’origine.", "Target tempo must stay between 50% and 200% of the original tempo.")
    if not math.isfinite(semitones) or not -12 <= semitones <= 12:
        raise with_message(ErrorCode.INVALID_REQUEST, language, "La transposition doit rester entre −12 et +12 demi-tons.", "Pitch shift must stay between −12 and +12 semitones.")

    source_kind, source_dir, names = resolve_source(payload, language)
    require_direct_storage_path(JOBS)
    require_direct_storage_path(TRANSFORM_ROOT)
    for name in names:
        if not is_storage_file(source_dir / STEM_FILES[name]):
            raise with_message(ErrorCode.FILE, language, "Une piste source est introuvable ou redirigée.", "A source track is missing or redirected.", status=404)
    requested_targets = payload.get("pitchTargets")
    if requested_targets is None:
        pitch_targets = list(names)
    elif not isinstance(requested_targets, list) or any(not isinstance(name, str) for name in requested_targets) or set(requested_targets) - set(names):
        raise with_message(ErrorCode.INVALID_REQUEST, language, "Choisissez une piste valide pour la transposition.", "Choose a valid track for pitch shifting.")
    else:
        pitch_targets = list(dict.fromkeys(requested_targets))
    source_id = payload.get("projectId") if source_kind == "project" else payload.get("jobId")
    if tempo == 1 and (semitones == 0 or not pitch_targets):
        root = "/api/library/projects" if source_kind == "project" else "/api/jobs"
        return {"transformId": None, "stems": {name: f"{root}/{source_id}/{name}" for name in names}, "stemFileBytes": {name: (source_dir / STEM_FILES[name]).stat().st_size for name in names}}

    pitch_ratio = 2 ** (semitones / 12)
    transform_id = transform_cache_id(source_kind, source_id, source_dir, names, tempo, pitch_ratio, pitch_targets)
    output_dir = TRANSFORM_ROOT / transform_id
    request_id = payload.get("requestId") if isinstance(payload.get("requestId"), str) and safe_id(payload["requestId"]) else uuid.uuid4().hex
    if not is_direct_storage_path(output_dir):
        raise with_message(ErrorCode.DISK, language, "Le dossier du rendu est redirigé ou inaccessible.", "The render directory is redirected or inaccessible.", status=500)
    cached = output_dir.is_dir() and all(is_storage_file(output_dir / STEM_FILES[name]) and (output_dir / STEM_FILES[name]).stat().st_size > 0 for name in names)
    if cached:
        sizes = {name: (output_dir / STEM_FILES[name]).stat().st_size for name in names}
        set_progress(request_id, status="completed", completed=len(names), total=len(names))
        return {"transformId": transform_id, "stems": {name: f"/api/transforms/{transform_id}/{name}" for name in names}, "stemFileBytes": sizes, "cacheHit": True}

    if output_dir.exists():
        if output_dir.is_dir():
            remove_direct_child_directory(TRANSFORM_ROOT, output_dir)

    # Reusing a completed render skips both FFmpeg checks and the expensive audio pass.
    executable = find_ffmpeg()
    if not executable:
        raise StudioError(ErrorCode.ENGINE, language=language, technical="FFmpeg was not found.")
    try:
        capability = await run_in_threadpool(subprocess.run, [executable, "-hide_banner", "-filters"], capture_output=True, text=True, timeout=30, check=False)
    except (FileNotFoundError, subprocess.TimeoutExpired) as exc:
        raise StudioError(ErrorCode.ENGINE, language=language, technical="Could not check FFmpeg's filters.") from exc
    if capability.returncode != 0 or "rubberband" not in capability.stdout:
        raise with_message(ErrorCode.ENGINE, language, "Cette version de FFmpeg ne dispose pas du filtre Rubber Band. Relancez install-and-run.ps1.", "This FFmpeg build lacks the Rubber Band filter. Run install-and-run.ps1.")

    input_bytes = sum((source_dir / STEM_FILES[name]).stat().st_size for name in names)
    estimate = int(input_bytes / tempo * 1.1)
    if estimate > MAX_OUTPUT_BYTES:
        raise with_message(ErrorCode.MEMORY, language, "Le rendu dépasserait la mémoire du mixeur. Réduisez la durée du morceau ou le changement de tempo.", "The render would exceed the mixer memory limit. Use a shorter track or a smaller tempo change.", status=413)
    if shutil.disk_usage(JOBS).free < estimate + MIN_FREE_DISK_BYTES:
        raise StudioError(ErrorCode.DISK, language=language, technical="Insufficient disk space for the tempo and pitch preview.")
    prune_transform_cache(estimate)
    set_progress(request_id, status="rendering", completed=0, total=len(names))
    try:
        sizes = await run_in_threadpool(render_stems, executable, source_dir, names, output_dir, tempo, pitch_ratio, pitch_targets, language, request_id)
        prune_transform_cache(0, keep_id=transform_id)
        set_progress(request_id, status="completed", completed=len(names), total=len(names))
    except Exception:
        set_progress(request_id, status="failed", completed=0, total=len(names))
        raise
    return {
        "transformId": transform_id,
        "stems": {name: f"/api/transforms/{transform_id}/{name}" for name in names},
        "stemFileBytes": sizes,
        "cacheHit": False,
    }


@router.get("/api/transforms/progress/{request_id}")
def get_transform_progress(request_id: str):
    if not safe_id(request_id):
        raise HTTPException(404, "Transform not found.")
    with progress_lock:
        progress = transform_progress.get(request_id)
        if progress is None:
            return {"status": "queued", "completed": 0, "total": 0}
        return {key: value for key, value in progress.items() if key != "updated"}


@router.get("/api/transforms/{transform_id}/{stem_name}")
def get_transformed_stem(transform_id: str, stem_name: str):
    if not safe_id(transform_id) or stem_name not in STEM_FILES:
        raise HTTPException(404, "Transformed track not found.")
    path = TRANSFORM_ROOT / transform_id / STEM_FILES[stem_name]
    if not is_storage_file(path):
        raise HTTPException(404, "Transformed track not found.")
    return FileResponse(path, media_type="audio/wav", filename=STEM_FILES[stem_name])
