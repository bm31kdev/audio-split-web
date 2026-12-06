from __future__ import annotations

import asyncio
import os
import re
import shutil
import subprocess
from functools import partial, wraps
from pathlib import Path

from fastapi import HTTPException
from starlette.concurrency import run_in_threadpool

from ..config import ROOT, MAX_AUDIO_DURATION_SECONDS
from ..errors import ErrorCode, StudioError, classify_exception, classify_tool_failure, with_message
from .project_store import is_direct_storage_path, is_storage_file
from .state import (
    active_processes, cache_operation_lock, cancelled_separations,
    pending_stem_deliveries, separation_states,
)
from .state import job_registry

def serialized_cache_operation(endpoint):
    """Keep cache deletion from racing an import, separation, or project copy."""
    @wraps(endpoint)
    async def wrapped(*args, **kwargs):
        request_id = None
        if endpoint.__name__ == "separate":
            request_id = kwargs.get("request_id")
        elif endpoint.__name__ == "refine_separation":
            request_id = kwargs.get("payload", {}).get("requestId")
        tracked = isinstance(request_id, str) and re.fullmatch(r"[0-9a-f]{32}", request_id)
        if tracked and request_id not in cancelled_separations:
            # The request has reached the route, but another serialized cache
            # operation may still hold the lock. Publish that wait immediately
            # instead of leaving the client at its pre-route "uploading" state.
            update_separation_state(request_id, status="queued", progress=0)
        async with cache_operation_lock:
            try:
                return await endpoint(*args, **kwargs)
            except HTTPException as exc:
                if tracked:
                    code = exc.code.value if isinstance(exc, StudioError) else str(exc.status_code)
                    terminal = "cancelled" if code == ErrorCode.CANCELLED else "failed"
                    update_separation_state(request_id, status=terminal, error=code)
                raise
            except Exception as exc:
                if tracked:
                    update_separation_state(request_id, status="failed", error=classify_exception(exc).value)
                raise
    return wrapped


def expire_stem_leases() -> None:
    now = asyncio.get_running_loop().time()
    job_registry.expire_deliveries(now)
    expired = [job_id for job_id, (_, expires_at) in pending_stem_deliveries.items() if expires_at <= now]
    for job_id in expired:
        pending_stem_deliveries.pop(job_id, None)


def acknowledge_stem_delivery(job_id: str, stem_name: str) -> None:
    job_registry.acknowledge_delivery(job_id, stem_name)
    lease = pending_stem_deliveries.get(job_id)
    if not lease:
        return
    remaining, expires_at = lease
    remaining.discard(stem_name)
    if remaining:
        pending_stem_deliveries[job_id] = (remaining, expires_at)
    else:
        pending_stem_deliveries.pop(job_id, None)


def measure_tree_bytes(directory: Path) -> int:
    total = 0
    if not is_direct_storage_path(directory):
        return total
    for parent, directories, filenames in os.walk(directory):
        current = Path(parent)
        directories[:] = [name for name in directories if is_direct_storage_path(current / name)]
        for name in filenames:
            path = current / name
            try:
                if is_storage_file(path):
                    total += path.stat().st_size
            except OSError:
                continue
    return total


def remove_temp_file(path: Path) -> None:
    path.unlink(missing_ok=True)


def find_ffprobe() -> str | None:
    found = shutil.which("ffprobe")
    if found:
        return found
    package_root = Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft" / "WinGet" / "Packages"
    if package_root.is_dir():
        for candidate in package_root.glob("Gyan.FFmpeg.*/*/bin/ffprobe.exe"):
            if candidate.is_file():
                return str(candidate)
    return None


def find_ffmpeg() -> str | None:
    found = shutil.which("ffmpeg")
    if found:
        return found
    package_root = Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft" / "WinGet" / "Packages"
    if package_root.is_dir():
        for candidate in package_root.glob("Gyan.FFmpeg.*/*/bin/ffmpeg.exe"):
            if candidate.is_file():
                return str(candidate)
    return None


def probe_duration(path: Path, language: str) -> float:
    executable = find_ffprobe()
    if not executable:
        raise StudioError(ErrorCode.ENGINE, language=language, technical="FFprobe was not found.")
    try:
        result = subprocess.run(
            [executable, "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", str(path)],
            capture_output=True, text=True, timeout=20, check=False,
        )
    except FileNotFoundError as exc:
        raise StudioError(ErrorCode.ENGINE, language=language) from exc
    except subprocess.TimeoutExpired as exc:
        raise StudioError(ErrorCode.TIMEOUT, language=language) from exc
    except OSError as exc:
        raise StudioError(classify_exception(exc), language=language) from exc
    if result.returncode:
        detail = result.stderr or "FFprobe did not return a duration."
        raise StudioError(classify_tool_failure(detail, ErrorCode.FILE), language=language, technical=detail)
    try:
        duration = float(result.stdout.strip())
    except ValueError:
        duration = 0
    if not 0 < duration < float("inf"):
        raise StudioError(ErrorCode.FILE, language=language, technical="FFprobe returned an invalid audio duration.")
    if duration > MAX_AUDIO_DURATION_SECONDS:
        raise with_message(ErrorCode.FILE, language, "La durée maximale prise en charge est de 15 minutes.", "The maximum supported audio duration is 15 minutes.", status=413)
    return duration


def read_log_tail(path: Path, maximum_bytes: int = 16_000) -> str:
    try:
        with path.open("rb") as log:
            log.seek(0, os.SEEK_END)
            offset = max(0, log.tell() - maximum_bytes)
            log.seek(offset)
            output = log.read()
            if offset:
                # Do not keep a clipped line that could start in a personal path.
                parts = re.split(br"[\r\n]", output, maxsplit=1)
                output = parts[1] if len(parts) == 2 else b""
            return output.decode("utf-8", errors="replace")
    except OSError:
        return ""


def update_separation_state(request_id: str, **values) -> None:
    # Keep the new registry authoritative for concurrent readers.  The legacy
    # dictionary is updated below until all older routes have migrated.
    generation = values.pop("generation", None)
    job_registry.update(request_id, generation=generation, **values)
    if request_id not in separation_states and len(separation_states) >= 128:
        for old_id, old_state in list(separation_states.items()):
            if old_id not in active_processes and old_state.get("status") in {"completed", "failed", "cancelled"}:
                separation_states.pop(old_id, None)
                if len(separation_states) < 128:
                    break
    state = separation_states.setdefault(request_id, {"status": "queued", "progress": 0})
    state.update(values)


def extract_demucs_progress(output: str) -> int | None:
    """Read the newest tqdm percentage, including ANSI-colored Windows output."""
    percentages = extract_demucs_progress_values(output)
    return percentages[-1] if percentages else None


def extract_demucs_progress_values(output: str) -> list[int]:
    """Read all tqdm percentages so repeated model bars can be combined."""
    plain_output = re.sub(r"\x1b\[[0-?]*[ -/]*[@-~]", "", output).replace("\r", "\n")
    percentages = re.findall(r"(?<![\d.])(\d{1,3})\s*%", plain_output)
    return [max(0, min(100, int(value))) for value in percentages]


async def run_demucs_with_progress(
    command: list[str], request_id: str, source_dir: Path, runtime_env: dict,
    *, generation: int | None = None,
) -> tuple[int, str, bool, bool]:
    """Run Demucs as a cancellable process and retain bounded progress output."""
    log_path = source_dir / "demucs.log"
    process = None
    started = asyncio.get_running_loop().time()
    timed_out = False
    audio_started = False
    audio_progress = 0
    model_count = 1
    with log_path.open("wb") as log:
        try:
            launch = partial(subprocess.Popen, command, stdout=log, stderr=subprocess.STDOUT, env=runtime_env, cwd=ROOT)
            process = await run_in_threadpool(launch)
            active_processes[request_id] = process
            job_registry.set_process(request_id, process, generation=generation)
            update_separation_state(request_id, status="model_loading", progress=0, generation=generation)

            while process.poll() is None:
                record = job_registry.get(request_id)
                if (record and record.cancel_requested) or request_id in cancelled_separations:
                    try:
                        process.kill()
                    except OSError:
                        pass
                    break
                if asyncio.get_running_loop().time() - started > 3600:
                    timed_out = True
                    try:
                        process.kill()
                    except OSError:
                        pass
                    break
                output = read_log_tail(log_path)
                # Demucs may download its checkpoint before it starts processing
                # audio. Keep those tqdm percentages separate from audio progress.
                track_marker = "separating track"
                if track_marker in output.lower():
                    audio_started = True
                if audio_started:
                    marker_index = output.lower().rfind(track_marker)
                    audio_output = output[marker_index:] if marker_index >= 0 else output
                    # Ensembles print one tqdm bar per sub-model. Their count
                    # and resets let us report one cumulative job percentage.
                    model_match = re.search(r"bag of\s+(\d+)\s+models", output, re.IGNORECASE)
                    if model_match:
                        model_count = max(1, int(model_match.group(1)))
                    progress_values = extract_demucs_progress_values(audio_output)
                    if progress_values:
                        completed_bars = sum(
                            previous >= 95 and current <= 5
                            for previous, current in zip(progress_values, progress_values[1:])
                        )
                        completed_bars = min(completed_bars, model_count - 1)
                        current_bar = progress_values[-1]
                        combined = (completed_bars * 100 + current_bar) / model_count
                        audio_progress = max(audio_progress, max(0, min(99, int(combined))))
                    update_separation_state(request_id, status="running", progress=audio_progress, generation=generation)
                elif "downloading:" in output.lower() or "downloaded " in output.lower():
                    progress = extract_demucs_progress(output)
                    update_separation_state(request_id, status="downloading_model", progress=max(0, min(99, progress)) if progress is not None else 0, generation=generation)
                else:
                    update_separation_state(request_id, status="model_loading", progress=0, generation=generation)
                await asyncio.sleep(0.35)

            try:
                await run_in_threadpool(process.wait, timeout=2)
            except subprocess.TimeoutExpired:
                process.kill()
                await run_in_threadpool(process.wait)
        finally:
            active_processes.pop(request_id, None)
            job_registry.set_process(request_id, None, generation=generation)

    output = read_log_tail(log_path)
    record = job_registry.get(request_id)
    was_cancelled = bool(record and record.cancel_requested) or request_id in cancelled_separations
    if was_cancelled:
        cancelled_separations.discard(request_id)
        job_registry.clear_cancel(request_id, generation=generation)
        update_separation_state(request_id, status="cancelled", progress=0, generation=generation)
    elif timed_out:
        update_separation_state(request_id, status="failed", error="timeout", generation=generation)
    elif process is not None and process.returncode == 0:
        update_separation_state(request_id, status="finalizing", progress=99, generation=generation)
    else:
        update_separation_state(request_id, status="failed", error="demucs", generation=generation)
    return (process.returncode if process is not None else 1), output, was_cancelled, timed_out


