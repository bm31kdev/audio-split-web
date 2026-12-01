from __future__ import annotations

from functools import lru_cache

from ..errors import ErrorCode, with_message


@lru_cache(maxsize=1)
def cuda_device_name() -> str | None:
    """Return the CUDA device name only when the installed Torch can use it."""
    try:
        import torch

        if not torch.cuda.is_available() or torch.cuda.device_count() < 1:
            return None
        return str(torch.cuda.get_device_name(0))
    except Exception:
        # A CPU-only Torch wheel, missing driver, or broken CUDA runtime all
        # mean that CUDA cannot be used by the Demucs process in this venv.
        return None


def resolve_compute_device(preference: str, language: str) -> tuple[str, str]:
    """Resolve auto/cuda/cpu to a device Demucs can actually launch with."""
    if preference not in {"auto", "cuda", "cpu"}:
        raise with_message(
            ErrorCode.INVALID_REQUEST,
            language,
            "Choix du périphérique invalide. Sélectionnez Automatique, GPU NVIDIA ou CPU.",
            "Invalid compute device. Select Automatic, NVIDIA GPU, or CPU.",
            status=400,
        )

    gpu_name = cuda_device_name()
    if preference == "cuda" and gpu_name is None:
        raise with_message(
            ErrorCode.GPU,
            language,
            "Le GPU NVIDIA n’est pas disponible dans cette installation de PyTorch. Choisissez Automatique ou CPU.",
            "The NVIDIA GPU is unavailable in this PyTorch installation. Choose Automatic or CPU.",
            status=400,
        )
    if preference == "cpu" or gpu_name is None:
        return "cpu", "CPU"
    return "cuda", gpu_name
