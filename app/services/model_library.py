from __future__ import annotations

import asyncio
import hashlib
import importlib.util
import logging
import os
from pathlib import Path
import threading
import uuid
from urllib.parse import urlparse
from urllib.request import Request, urlopen

import yaml

from .separation_engines import ENGINE_REGISTRY

logger = logging.getLogger(__name__)
DEMUCS_ROOT_URL = "https://dl.fbaipublicfiles.com/demucs/"
MODEL_ESTIMATED_BYTES = {
    "mdx": 700_000_000,
    "mdx_extra": 700_000_000,
    "htdemucs": 90_000_000,
    "htdemucs_ft": 350_000_000,
    "hdemucs_mmi": 180_000_000,
    "htdemucs_6s": 60_000_000,
}
_download_records: dict[str, dict[str, object]] = {}
_active_downloads: dict[str, str] = {}
_download_tasks: dict[str, asyncio.Task] = {}
_download_lock = threading.Lock()


class ModelDeletionConflict(RuntimeError):
    def __init__(self, reason: str):
        self.reason = reason
        super().__init__(reason)


def _remote_root() -> Path:
    spec = importlib.util.find_spec("demucs")
    if spec is None or spec.origin is None:
        raise RuntimeError("The installed Demucs package could not be located.")
    return Path(spec.origin).parent / "remote"


def _checkpoint_cache_dir() -> Path:
    torch_home = os.environ.get("TORCH_HOME")
    if torch_home:
        torch_root = Path(torch_home).expanduser()
    elif os.environ.get("XDG_CACHE_HOME"):
        torch_root = Path(os.environ["XDG_CACHE_HOME"]).expanduser() / "torch"
    else:
        torch_root = Path.home() / ".cache" / "torch"
    return torch_root / "hub" / "checkpoints"


def _checkpoint_urls() -> dict[str, str]:
    root = ""
    urls: dict[str, str] = {}
    for raw_line in (_remote_root() / "files.txt").read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("root:"):
            root = line.split(":", 1)[1].strip()
            continue
        signature = line.split("-", 1)[0]
        urls[signature] = DEMUCS_ROOT_URL + root + line
    return urls


def _checkpoint_paths(model_id: str) -> list[tuple[str, Path]]:
    if model_id not in MODEL_ESTIMATED_BYTES:
        raise ValueError(f"Unknown separation model: {model_id!r}")

    remote_root = _remote_root()
    config_path = remote_root / f"{model_id}.yaml"
    if not config_path.is_file():
        raise RuntimeError(f"Demucs model metadata is missing: {config_path.name}")

    config = yaml.safe_load(config_path.read_text(encoding="utf-8"))
    signatures = config.get("models") if isinstance(config, dict) else None
    if not isinstance(signatures, list) or not signatures:
        raise RuntimeError(f"Demucs model metadata is invalid: {config_path.name}")

    urls = _checkpoint_urls()
    checkpoints: list[tuple[str, Path]] = []
    for signature in signatures:
        url = urls.get(signature)
        if not url:
            raise RuntimeError(f"Demucs checkpoint signature is unavailable: {signature!r}")
        checkpoints.append((url, _checkpoint_cache_dir() / Path(urlparse(url).path).name))
    return checkpoints


def is_model_downloaded(model_id: str) -> bool:
    return all(path.is_file() and path.stat().st_size > 0 for _, path in _checkpoint_paths(model_id))


def list_models() -> list[dict[str, object]]:
    models: dict[str, dict[str, object]] = {}
    for config in ENGINE_REGISTRY.configs.values():
        model_id = str(config["model"])
        if model_id in models:
            continue
        models[model_id] = {
            "id": model_id,
            "label": config["label"],
            "estimatedBytes": MODEL_ESTIMATED_BYTES[model_id],
            "downloaded": is_model_downloaded(model_id),
        }
    return list(models.values())


def list_engines() -> list[dict[str, object]]:
    return [
        {
            "id": engine_id,
            "model": str(config["model"]),
            "label": config["label"],
            "downloaded": is_model_downloaded(str(config["model"])),
        }
        for engine_id, config in ENGINE_REGISTRY.configs.items()
        if config.get("selectable", True)
    ]


def _download_checkpoint(url: str, destination: Path, on_progress) -> None:
    expected_hash = destination.name.split("-", 1)[0]
    partial = destination.with_name(f".{destination.name}.{uuid.uuid4().hex}.partial")
    digest = hashlib.sha256()
    received = 0
    try:
        request = Request(url, headers={"User-Agent": "AudioSplitStudio"})
        with urlopen(request, timeout=60) as response, partial.open("wb") as target:
            total = int(response.headers.get("Content-Length", "0") or 0)
            while chunk := response.read(1024 * 1024):
                target.write(chunk)
                digest.update(chunk)
                received += len(chunk)
                on_progress(received, total)
        if not digest.hexdigest().startswith(expected_hash):
            raise RuntimeError(f"Checkpoint checksum verification failed for {destination.name}.")
        partial.replace(destination)
    finally:
        if partial.exists():
            partial.unlink()


def _download_model_files(model_id: str, on_progress) -> None:
    checkpoints = _checkpoint_paths(model_id)
    checkpoint_count = len(checkpoints)
    cache_dir = _checkpoint_cache_dir()
    cache_dir.mkdir(parents=True, exist_ok=True)

    for index, (url, destination) in enumerate(checkpoints):
        if destination.is_file() and destination.stat().st_size > 0:
            on_progress(round((index + 1) / checkpoint_count * 100), index + 1, checkpoint_count)
            continue

        def update_file_progress(received: int, total: int) -> None:
            fraction = min(1, received / total) if total > 0 else 0
            progress = round((index + fraction) / checkpoint_count * 100)
            on_progress(min(99, progress), index, checkpoint_count)

        _download_checkpoint(url, destination, update_file_progress)
        on_progress(round((index + 1) / checkpoint_count * 100), index + 1, checkpoint_count)


def _download_snapshot(download_id: str) -> dict[str, object] | None:
    with _download_lock:
        record = _download_records.get(download_id)
        return dict(record) if record else None


async def _run_model_download(download_id: str, model_id: str) -> None:
    def update_progress(progress: int, completed_files: int, total_files: int) -> None:
        with _download_lock:
            record = _download_records.get(download_id)
            if record and record["status"] == "downloading":
                record.update(progress=progress, completedFiles=completed_files, totalFiles=total_files)

    try:
        await asyncio.to_thread(_download_model_files, model_id, update_progress)
    except Exception as exc:
        logger.exception("Model download failed for %s.", model_id)
        with _download_lock:
            record = _download_records.get(download_id)
            if record:
                record.update(status="failed", error=str(exc))
    else:
        with _download_lock:
            record = _download_records.get(download_id)
            if record:
                record.update(status="complete", progress=100, completedFiles=record["totalFiles"])
    finally:
        with _download_lock:
            _active_downloads.pop(model_id, None)
            _download_tasks.pop(download_id, None)


def start_model_download(model_id: str) -> dict[str, object]:
    checkpoints = _checkpoint_paths(model_id)
    with _download_lock:
        if all(path.is_file() and path.stat().st_size > 0 for _, path in checkpoints):
            return {
                "id": None,
                "modelId": model_id,
                "status": "complete",
                "progress": 100,
                "completedFiles": len(checkpoints),
                "totalFiles": len(checkpoints),
            }
        active_id = _active_downloads.get(model_id)
        if active_id:
            active_record = _download_records[active_id]
            return dict(active_record)

        download_id = uuid.uuid4().hex
        record = {
            "id": download_id,
            "modelId": model_id,
            "status": "downloading",
            "progress": 0,
            "completedFiles": 0,
            "totalFiles": len(checkpoints),
        }
        _download_records[download_id] = record
        _active_downloads[model_id] = download_id
        task = asyncio.create_task(_run_model_download(download_id, model_id))
        _download_tasks[download_id] = task
        return dict(record)


def get_model_download(download_id: str) -> dict[str, object] | None:
    return _download_snapshot(download_id)


def remove_model_checkpoints(model_id: str) -> dict[str, object]:
    checkpoints = _checkpoint_paths(model_id)
    target_paths = {path for _, path in checkpoints}

    with _download_lock:
        if model_id in _active_downloads:
            raise ModelDeletionConflict("download")

        shared_paths = set()
        for other_model_id in MODEL_ESTIMATED_BYTES:
            if other_model_id == model_id:
                continue
            shared_paths.update(
                target_paths.intersection(path for _, path in _checkpoint_paths(other_model_id))
            )

        removable_paths = target_paths - shared_paths
        if target_paths and not removable_paths:
            raise ModelDeletionConflict("shared")

        removed_files = 0
        for path in removable_paths:
            if path.is_file() or path.is_symlink():
                path.unlink()
                removed_files += 1

    return {"deleted": True, "modelId": model_id, "removedFiles": removed_files}
