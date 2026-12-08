from __future__ import annotations

import importlib.util
import os
from pathlib import Path
from urllib.parse import urlparse

import yaml

from .separation_engines import ENGINE_REGISTRY

DEMUCS_ROOT_URL = "https://dl.fbaipublicfiles.com/demucs/"
MODEL_ESTIMATED_BYTES = {
    "mdx": 700_000_000,
    "mdx_extra": 700_000_000,
    "htdemucs": 90_000_000,
    "htdemucs_ft": 350_000_000,
    "hdemucs_mmi": 180_000_000,
    "htdemucs_6s": 60_000_000,
}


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
