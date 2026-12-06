from __future__ import annotations

import asyncio
import hashlib
import os
import shutil
import sys
import uuid
from collections.abc import Iterable
from pathlib import Path

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask
from starlette.concurrency import run_in_threadpool

from ...config import (
    ALLOWED, JOBS, MAX_UPLOAD_BYTES, MAX_DECODED_STEM_BYTES, MAX_CACHE_BYTES,
    MIN_FREE_DISK_BYTES, STEM_DELIVERY_LEASE_SECONDS, UPLOADS,
)
from ...errors import ErrorCode, StudioError, classify_exception, classify_tool_failure, is_cuda_out_of_memory, with_message
from ...services.state import (
    cancelled_separations, demucs_semaphore, job_sources, job_stems,
    pending_stem_deliveries, separation_states, job_registry,
)
from ...services.runtime import (
    acknowledge_stem_delivery, expire_stem_leases, measure_tree_bytes, probe_duration,
    run_demucs_with_progress, serialized_cache_operation, update_separation_state,
)
from ...services.compute_device import resolve_compute_device
from ...services.project_store import (
    clear_directory_children, is_storage_file, localized, project_path, read_project_manifest,
    remove_direct_child_directory,
    require_direct_storage_path, safe_id,
)
from ...services.separation_engines import DEMUCS_ENGINE, ENGINE_CONFIGS, ENGINE_REGISTRY, SUPPORTED_ENGINES, normalize_engine

router = APIRouter()
JOB_CACHE_DIRECTORIES = {config["model"] for config in ENGINE_CONFIGS.values()} | {"transforms"}


def discard_generated_directory(parent: Path, child: Path) -> None:
    """Best-effort cleanup limited to generated jobs and upload storage."""
    try:
        candidate = child.absolute()
        managed_roots = (JOBS.absolute(), UPLOADS.absolute())
        if not any(candidate != root and candidate.is_relative_to(root) for root in managed_roots):
            return
        remove_direct_child_directory(parent, child, ignore_errors=True)
    except (OSError, RuntimeError):
        pass


def nonempty_stem(path: Path) -> bool:
    try:
        return is_storage_file(path) and path.stat().st_size > 0
    except OSError:
        return False


def complete_stems(directory: Path, filenames: Iterable[str]) -> bool:
    return all(nonempty_stem(directory / filename) for filename in filenames)


async def run_demucs_with_gpu_memory_retry(
    command: list[str], request_id: str, source_dir: Path, runtime_env: dict, stem_dir: Path,
    *, generation: int | None = None,
) -> tuple[int, str, bool, bool]:
    """Retry one CUDA OOM with a smaller, supported Demucs segment."""
    result = await run_demucs_with_progress(command, request_id, source_dir, runtime_env, generation=generation)
    returncode, output, was_cancelled, timed_out = result
    if device_is_cpu(command) or returncode == 0 or was_cancelled or timed_out:
        return result
    if not is_cuda_out_of_memory(output):
        return result

    try:
        segment_index = command.index("--segment") + 1
        current_segment = int(command[segment_index])
    except (ValueError, IndexError):
        return result
    if current_segment <= 1:
        return result

    retry_segment = max(1, current_segment // 2)
    discard_generated_directory(stem_dir.parent, stem_dir)
    retry_command = command.copy()
    retry_command[segment_index] = str(retry_segment)
    update_separation_state(request_id, status="queued", progress=0, generation=generation)
    return await run_demucs_with_progress(retry_command, request_id, source_dir, runtime_env, generation=generation)


def device_is_cpu(command: list[str]) -> bool:
    try:
        return command[command.index("--device") + 1] != "cuda"
    except (ValueError, IndexError):
        return True


@router.delete("/api/cache")
@serialized_cache_operation
async def clear_cache(lang: str = "fr", force: bool = False):
    # Both folders contain generated local data only: no user source is touched.
    expire_stem_leases()
    active_statuses = {"preparing", "queued", "downloading_model", "model_loading", "running"}
    registry_active = job_registry.active()
    if any(record.status in active_statuses for record in registry_active):
        raise with_message(ErrorCode.CONFLICT, lang, "Des pistes sont encore en cours de chargement. Réessayez dans quelques secondes.", "Tracks are still loading. Try again in a few seconds.")
    # A confirmed cache action may clear stale delivery leases left by a
    # completed browser session; no active separation is allowed above.
    if (pending_stem_deliveries or job_registry.has_deliveries()) and not force:
        raise with_message(ErrorCode.CONFLICT, lang, "Des pistes sont encore en cours de chargement. Réessayez dans quelques secondes.", "Tracks are still loading. Try again in a few seconds.")
    # Validate both roots before scheduling any removal.
    require_direct_storage_path(JOBS)
    require_direct_storage_path(UPLOADS)
    removed_jobs, removed_uploads = await asyncio.gather(
        run_in_threadpool(clear_directory_children, JOBS, JOB_CACHE_DIRECTORIES.__contains__),
        run_in_threadpool(clear_directory_children, UPLOADS, safe_id),
    )
    job_stems.clear()
    job_sources.clear()
    pending_stem_deliveries.clear()
    job_registry.clear()
    return {
        "cleared": True,
        "removedJobs": removed_jobs,
        "removedUploads": removed_uploads,
        "message": localized(lang, "Le cache AudioSplit a été vidé.", "AudioSplit cache cleared."),
    }


@router.get("/api/separations/{request_id}")
def separation_status(request_id: str):
    if not safe_id(request_id):
        raise HTTPException(404, "Separation not found.")
    record = job_registry.get(request_id)
    state = {
        "status": record.status,
        "progress": record.progress,
        **record.metadata,
    } if record else separation_states.get(request_id)
    if state is None and request_id in cancelled_separations:
        return {"status": "canceling", "progress": 0}
    if state is None:
        # The browser starts polling before the multipart upload has finished.
        # FastAPI only enters the upload handler after parsing that body, so a
        # valid request can briefly have no in-memory status record yet.
        return {"status": "uploading", "progress": 0}
    return dict(state)


@router.post("/api/separations/{request_id}/cancel")
def cancel_separation(request_id: str, lang: str = "fr"):
    if not safe_id(request_id):
        raise HTTPException(404, "Separation not found.")
    record = job_registry.get(request_id)
    state = {
        "status": record.status,
        "progress": record.progress,
    } if record else separation_states.get(request_id, {})
    if state.get("status") in {"completed", "failed", "cancelled"}:
        raise with_message(ErrorCode.CONFLICT, lang, "Cette séparation est déjà terminée.", "This separation has already finished.")
    if request_id not in cancelled_separations and len(cancelled_separations) >= 128:
        cancelled_separations.pop()
    cancelled_separations.add(request_id)
    _, process = job_registry.request_cancel(request_id)
    if process and process.poll() is None:
        try:
            # Demucs can be inside a long-running native Torch call that does
            # not return promptly to Python; force-stop it on user cancel.
            process.kill()
        except OSError:
            pass
    update_separation_state(
        request_id,
        status="canceling",
        progress=state.get("progress", 0),
        generation=record.generation if record else None,
    )
    return {"accepted": True}


@router.get("/api/separation/engines")
def list_separation_engines():
    """Return the model catalog for the settings UI without duplicating it there."""
    return {
        "engines": [
            {"id": engine_id, "label": config["label"]}
            for engine_id, config in ENGINE_REGISTRY.configs.items()
            if config.get("selectable", True)
        ],
    }


@router.post("/api/separate")
@serialized_cache_operation
async def separate(file: UploadFile = File(...), mode: str = Form("simple"), engine: str = Form("fast"), language: str = Form("fr"), request_id: str | None = Form(None), device: str = Form("auto")):
    return await separate_source(file, mode, engine, language, request_id, device=device)


@router.post("/api/separations/refine")
@serialized_cache_operation
async def refine_separation(payload: dict):
    language = "en" if payload.get("language") == "en" else "fr"
    project_id, job_id = payload.get("projectId"), payload.get("jobId")
    source = None
    mode = None
    engine = "htdemucs_ft"
    if isinstance(project_id, str) and safe_id(project_id):
        directory = project_path(project_id)
        manifest = read_project_manifest(directory)
        mode = manifest["mode"]
        if mode == "six_stems":
            engine = "htdemucs_6s"
        candidates = [
            path for path in directory.glob("source.*")
            if path.suffix.lower() in ALLOWED and is_storage_file(path)
        ]
        if len(candidates) == 1:
            source = candidates[0]
    elif isinstance(job_id, str) and safe_id(job_id):
        artifacts = job_registry.get_job_artifacts(job_id)
        source, stem_dir = artifacts[:2] if artifacts else (job_sources.get(job_id), job_stems.get(job_id))
        if stem_dir:
            mode = (
                "simple" if is_storage_file(stem_dir / "no_vocals.wav")
                else "six_stems" if all(is_storage_file(stem_dir / f"{name}.wav") for name in ("guitar", "piano"))
                else "detailed"
            )
            if mode == "six_stems":
                engine = "htdemucs_6s"
    if not source or not is_storage_file(source) or mode not in {"simple", "detailed", "six_stems"}:
        raise with_message(ErrorCode.FILE, language, "Le fichier original est introuvable. Rouvrez un projet enregistré ou réimportez le morceau.", "The original audio is unavailable. Reopen a saved project or import the song again.", status=404)
    try:
        original = source.open("rb")
    except FileNotFoundError as exc:
        raise StudioError(ErrorCode.FILE, status=404, language=language) from exc
    except OSError as exc:
        raise StudioError(classify_exception(exc), language=language) from exc
    with original:
        file = UploadFile(original, filename=source.name, size=source.stat().st_size)
        return await separate_source(file, mode, engine, language, payload.get("requestId"), device=payload.get("device", "auto"), refinement=True)


async def separate_source(file: UploadFile, mode: str, engine: str, language: str, request_id: str | None, *, device: str = "auto", refinement: bool = False):
    request_id = request_id or uuid.uuid4().hex
    if not isinstance(request_id, str) or not safe_id(request_id):
        raise StudioError(ErrorCode.INVALID_REQUEST, language=language, technical="Invalid separation identifier.")
    record = job_registry.register(request_id, status="preparing")
    if request_id in cancelled_separations:
        cancelled_separations.discard(request_id)
        update_separation_state(request_id, status="cancelled", progress=0)
        raise StudioError(ErrorCode.CANCELLED, language=language)
    update_separation_state(request_id, status="preparing", progress=0, generation=record.generation)
    # Validate the extension before creating a job folder on disk.
    suffix = Path(file.filename or "audio").suffix.lower()
    if suffix not in ALLOWED:
        raise with_message(ErrorCode.FILE, language, "Format non pris en charge. Utilisez MP3, WAV, FLAC, M4A ou OGG.", "Unsupported format. Use MP3, WAV, FLAC, M4A, or OGG.")
    if mode not in {"simple", "detailed", "six_stems"}:
        raise with_message(ErrorCode.INVALID_REQUEST, language, "Le mode de séparation est invalide.", "The separation mode is invalid.")
    if engine not in SUPPORTED_ENGINES:
        raise with_message(ErrorCode.MODEL, language, "Ce modèle est indisponible. Choisissez un modèle dans Paramètres.", "This model is unavailable. Select a model in Settings.", status=400)
    engine = normalize_engine(engine)
    # A previous UI selection can outlive a mode change. Keep the request
    # usable instead of returning a confusing compatibility error: the six-
    # stem engine is reserved for six_stems, while the regular modes use the
    # stable HTDemucs configuration.
    if mode == "six_stems":
        engine = "htdemucs_6s"
    elif engine == "htdemucs_6s":
        engine = "htdemucs"
    engine_config = ENGINE_CONFIGS[engine]
    if not engine_config.get("selectable", True):
        raise with_message(ErrorCode.MODEL, language, "Ce modèle n’est pas encore disponible dans l’application.", "This model is not available in the application yet.", status=400)
    try:
        device, device_name = await run_in_threadpool(resolve_compute_device, device, language)
    except StudioError:
        raise
    upload_limit = with_message(ErrorCode.FILE, language, "Le fichier audio dépasse la limite de 512 Mio.", "The audio file exceeds the 512 MiB limit.", status=413)
    if file.size is not None and file.size > MAX_UPLOAD_BYTES:
        raise upload_limit

    if device not in engine_config["devices"] or mode not in engine_config["tracksByMode"]:
        raise with_message(ErrorCode.INVALID_REQUEST, language, "Ce moteur ne prend pas en charge ces réglages.", "This engine does not support these settings.", status=400)
    model_name = engine_config["model"]
    require_direct_storage_path(JOBS / model_name)
    require_direct_storage_path(UPLOADS)
    segment = engine_config["segment"]
    # Refinement favors separation quality over speed: more overlap and one
    # deterministic shift reduce bleed and boundary artifacts between stems.
    overlap = "0.5" if refinement else engine_config["overlap"]
    shifts = "1" if refinement else "0"
    filenames = {
        "simple": {"vocals": "vocals.wav", "accompaniment": "no_vocals.wav"},
        "detailed": {"vocals": "vocals.wav", "drums": "drums.wav", "bass": "bass.wav", "other": "other.wav"},
        "six_stems": {"vocals": "vocals.wav", "drums": "drums.wav", "bass": "bass.wav", "guitar": "guitar.wav", "piano": "piano.wav", "other": "other.wav"},
    }[mode]
    pipeline_key = hashlib.sha256(f"demucs=4.0.1|{mode}|{engine}|{model_name}|{segment}|{overlap}|shifts={shifts}|jobs=1|device={device}".encode()).hexdigest()[:12]

    # Hashing the upload and pipeline settings gives each configuration a safe cache entry.
    job_id = uuid.uuid4().hex
    source_dir = UPLOADS / job_id
    try:
        source_dir.mkdir()
    except OSError as exc:
        raise StudioError(classify_exception(exc), language=language) from exc
    temporary_source = source_dir / f"source{suffix}"
    digest = hashlib.sha256()
    total_bytes = 0
    try:
        with temporary_source.open("wb") as target:
            while chunk := await file.read(1024 * 1024):
                total_bytes += len(chunk)
                if total_bytes > MAX_UPLOAD_BYTES:
                    raise upload_limit
                digest.update(chunk)
                target.write(chunk)
        source = source_dir / f"audio-{digest.hexdigest()}-{pipeline_key}{suffix}"
        temporary_source.rename(source)
    except BaseException:
        discard_generated_directory(UPLOADS, source_dir)
        raise

    try:
        duration = probe_duration(source, language)
    except BaseException:
        discard_generated_directory(UPLOADS, source_dir)
        raise
    if request_id in cancelled_separations:
        cancelled_separations.discard(request_id)
        discard_generated_directory(UPLOADS, source_dir)
        update_separation_state(request_id, status="cancelled", progress=0)
        raise StudioError(ErrorCode.CANCELLED, language=language)

    # All options use official, non-quantized Demucs checkpoints that work
    # without DiffQ. --two-stems keeps only vocals and accompaniment in simple mode.
    # Smaller CPU chunks prevent a large song from requesting several gigabytes
    # of RAM in one Demucs pass. Disabling random shifts keeps Fast responsive.
    # The model name is part of the cache key because quality modes differ.
    stem_dir = JOBS / model_name / source.stem
    try:
        require_direct_storage_path(stem_dir)
    except StudioError:
        discard_generated_directory(UPLOADS, source_dir)
        raise
    cached = complete_stems(stem_dir, filenames.values())
    cache_bytes = measure_tree_bytes(JOBS) + measure_tree_bytes(UPLOADS)
    expected_output_bytes = int(duration * 44_100 * 2 * 4 * len(filenames))
    if expected_output_bytes > MAX_DECODED_STEM_BYTES:
        discard_generated_directory(UPLOADS, source_dir)
        raise with_message(ErrorCode.MEMORY, language, "Ces pistes dépasseraient la mémoire prévue pour le mixeur. Choisissez un morceau plus court ou le mode simple.", "These stems would exceed the mixer's memory limit. Choose a shorter track or Simple mode.", status=413)
    if not cached:
        if cache_bytes > MAX_CACHE_BYTES:
            discard_generated_directory(UPLOADS, source_dir)
            raise with_message(ErrorCode.DISK, language, "Le cache AudioSplit dépasse 10 Gio. Videz-le dans Paramètres avant de réessayer.", "The AudioSplit cache exceeds 10 GiB. Clear it in Settings before retrying.")
        if cache_bytes + expected_output_bytes > MAX_CACHE_BYTES:
            discard_generated_directory(UPLOADS, source_dir)
            raise with_message(ErrorCode.DISK, language, "Cette séparation dépasserait la limite de 10 Gio du cache. Videz-le dans Paramètres.", "This separation would exceed the 10 GiB cache limit. Clear the cache in Settings.")
        free_bytes = shutil.disk_usage(JOBS).free
        if free_bytes < expected_output_bytes + MIN_FREE_DISK_BYTES:
            discard_generated_directory(UPLOADS, source_dir)
            raise StudioError(ErrorCode.DISK, language=language, technical="Insufficient disk space for separation.")
    if cached:
        job_stems[job_id] = stem_dir
        job_sources[job_id] = source
        job_registry.set_artifacts(request_id, source=source, stems=stem_dir, generation=record.generation)
        job_registry.set_job_artifacts(job_id, request_id, source=source, stems=stem_dir)
        pending_stem_deliveries[job_id] = (set(filenames), asyncio.get_running_loop().time() + STEM_DELIVERY_LEASE_SECONDS)
        job_registry.set_delivery(job_id, set(filenames), asyncio.get_running_loop().time() + STEM_DELIVERY_LEASE_SECONDS)
        update_separation_state(request_id, status="completed", progress=100)
        return {"jobId": job_id, "cacheHit": True, "duration": duration, "device": {"type": device, "name": device_name}, "stems": {name: f"/api/jobs/{job_id}/{name}" for name in filenames}}

    # Use the current virtual-environment Python to avoid calling a global Demucs.
    cpu_count = max(1, os.cpu_count() or 1)
    # Keep refinement deterministic and memory-friendly. More overlap and one
    # shift already increase compute; parallel workers would add contention.
    cpu_workers = 1
    command = DEMUCS_ENGINE.build_command(
        python=sys.executable, model=model_name, segment=segment, overlap=overlap,
        device=device, jobs=cpu_workers, output=JOBS, source=source, mode=mode, shifts=shifts,
    )
    update_separation_state(request_id, status="queued", progress=0)
    async with demucs_semaphore:
        if request_id in cancelled_separations:
            cancelled_separations.discard(request_id)
            discard_generated_directory(UPLOADS, source_dir)
            update_separation_state(request_id, status="cancelled", progress=0)
            raise StudioError(ErrorCode.CANCELLED, language=language)
        # Another request may have finished this exact track while this one waited.
        if complete_stems(stem_dir, filenames.values()):
            job_stems[job_id] = stem_dir
            job_sources[job_id] = source
            job_registry.set_artifacts(request_id, source=source, stems=stem_dir, generation=record.generation)
            job_registry.set_job_artifacts(job_id, request_id, source=source, stems=stem_dir)
            pending_stem_deliveries[job_id] = (set(filenames), asyncio.get_running_loop().time() + STEM_DELIVERY_LEASE_SECONDS)
            job_registry.set_delivery(job_id, set(filenames), asyncio.get_running_loop().time() + STEM_DELIVERY_LEASE_SECONDS)
            update_separation_state(request_id, status="completed", progress=100)
            return {"jobId": job_id, "cacheHit": True, "duration": duration, "device": {"type": device, "name": device_name}, "stems": {name: f"/api/jobs/{job_id}/{name}" for name in filenames}}
        try:
            # Never let Demucs overwrite files from a partial output tree.
            if stem_dir.exists():
                discard_generated_directory(stem_dir.parent, stem_dir)
            thread_count = str(max(1, min(4, cpu_count // cpu_workers)))
            runtime_env = {**os.environ, "OMP_NUM_THREADS": thread_count, "MKL_NUM_THREADS": thread_count}
            returncode, output, was_cancelled, timed_out = await run_demucs_with_gpu_memory_retry(
                command, request_id, source_dir, runtime_env, stem_dir, generation=record.generation,
            )
        except Exception as exc:
            # A failed worker must not leave uploaded copies or partial stems behind.
            discard_generated_directory(UPLOADS, source_dir)
            discard_generated_directory(stem_dir.parent, stem_dir)
            code = ErrorCode.ENGINE if isinstance(exc, FileNotFoundError) else classify_exception(exc)
            raise StudioError(code, language=language, technical="The Demucs process could not run.") from exc
        if was_cancelled:
            discard_generated_directory(UPLOADS, source_dir)
            discard_generated_directory(stem_dir.parent, stem_dir)
            raise StudioError(ErrorCode.CANCELLED, language=language)
        if timed_out:
            discard_generated_directory(UPLOADS, source_dir)
            discard_generated_directory(stem_dir.parent, stem_dir)
            raise StudioError(ErrorCode.TIMEOUT, language=language, technical=f"Demucs separation exceeded one hour. Model: {model_name}.\n{output}")

    if returncode != 0:
        discard_generated_directory(stem_dir.parent, stem_dir)
        discard_generated_directory(UPLOADS, source_dir)
        technical = f"Demucs {model_name}, separation {request_id}, exit {returncode}.\n{output}"
        if device == "cuda" and is_cuda_out_of_memory(output):
            raise with_message(
                ErrorCode.GPU, language,
                "Le GPU NVIDIA manque encore de mémoire après une nouvelle tentative avec des segments plus courts. "
                "Dans Paramètres, choisissez le périphérique CPU puis relancez la séparation.",
                "The NVIDIA GPU still ran out of memory after retrying with shorter segments. "
                "In Settings, choose CPU as the compute device, then retry the separation.",
            ) from None
        code = classify_tool_failure(output, ErrorCode.MODEL)
        raise StudioError(code, language=language, technical=technical)

    if not complete_stems(stem_dir, filenames.values()):
        discard_generated_directory(stem_dir.parent, stem_dir)
        discard_generated_directory(UPLOADS, source_dir)
        raise StudioError(ErrorCode.MODEL, language=language, technical=f"Demucs {model_name} did not produce all expected stems.\n{output}")
    job_stems[job_id] = stem_dir
    job_sources[job_id] = source
    job_registry.set_artifacts(request_id, source=source, stems=stem_dir, generation=record.generation)
    job_registry.set_job_artifacts(job_id, request_id, source=source, stems=stem_dir)
    pending_stem_deliveries[job_id] = (set(filenames), asyncio.get_running_loop().time() + STEM_DELIVERY_LEASE_SECONDS)
    job_registry.set_delivery(job_id, set(filenames), asyncio.get_running_loop().time() + STEM_DELIVERY_LEASE_SECONDS)
    update_separation_state(request_id, status="completed", progress=100)
    return {
        "jobId": job_id,
        "cacheHit": False,
        "duration": duration,
        "device": {"type": device, "name": device_name},
        "stems": {name: f"/api/jobs/{job_id}/{name}" for name in filenames},
    }


@router.get("/api/jobs/{job_id}/{stem}")
def stem(job_id: str, stem: str, lang: str = "fr"):
    # Never use unchecked URL values as file-system paths.
    if stem not in {"vocals", "accompaniment", "drums", "bass", "guitar", "piano", "other"} or not safe_id(job_id):
        raise HTTPException(404)
    filename = "no_vocals.wav" if stem == "accompaniment" else f"{stem}.wav"
    artifacts = job_registry.get_job_artifacts(job_id)
    stem_dir = artifacts[1] if artifacts else job_stems.get(job_id)
    if not stem_dir:
        raise StudioError(ErrorCode.FILE, status=404, language=lang, technical="The separated track is no longer cached.")
    path = stem_dir / filename
    if not nonempty_stem(path):
        raise StudioError(ErrorCode.FILE, status=404, language=lang, technical="The cached track is missing or empty.")
    return FileResponse(path, media_type="audio/wav", filename=f"{stem}.wav", background=BackgroundTask(acknowledge_stem_delivery, job_id, stem))
