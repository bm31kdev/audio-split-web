"""Registry of local separation models and legacy engine aliases."""

from __future__ import annotations

from collections.abc import Mapping
from pathlib import Path
from typing import Protocol, runtime_checkable


@runtime_checkable
class SeparationEngine(Protocol):
    """Common contract for a local audio-separation backend."""

    def build_command(
        self, *, python: str, model: str, segment: str, overlap: str,
        device: str, jobs: int, output: Path, source: Path, mode: str,
    ) -> list[str]: ...


class DemucsSeparationEngine:
    """Demucs implementation of the common separation-engine contract."""

    def build_command(
        self, *, python: str, model: str, segment: str, overlap: str,
        device: str, jobs: int, output: Path, source: Path, mode: str,
    ) -> list[str]:
        command = [
            python, "-m", "demucs", "--name", model, "--device", device,
            "--segment", segment, "--overlap", overlap, "--shifts", "0",
            "--jobs", str(jobs), "--out", str(output),
        ]
        if mode == "simple":
            command.extend(["--two-stems", "vocals"])
        command.append(str(source))
        return command


DEMUCS_ENGINE: SeparationEngine = DemucsSeparationEngine()


class EngineRegistry:
    """Store model settings and aliases behind one extensible lookup API."""

    def __init__(self) -> None:
        self._configs: dict[str, dict[str, object]] = {}
        self._aliases: dict[str, str] = {}

    def register(self, engine_id: str, config: Mapping[str, object]) -> None:
        if not engine_id or engine_id in self._configs or engine_id in self._aliases:
            raise ValueError(f"Invalid or duplicate separation engine ID: {engine_id!r}")
        required = {"model", "segment", "overlap", "label", "devices", "tracksByMode", "parameters"}
        if required - config.keys():
            raise ValueError(f"Engine config is missing metadata: {sorted(required - config.keys())}")
        if not isinstance(config["model"], str) or not config["model"]:
            raise ValueError("An engine config must identify its model.")
        devices = config["devices"]
        tracks = config["tracksByMode"]
        if not isinstance(devices, tuple) or not devices or any(device not in {"cpu", "cuda"} for device in devices):
            raise ValueError("Engine config must declare supported CPU/CUDA devices.")
        if not isinstance(tracks, Mapping) or not tracks or any(not isinstance(names, tuple) or not names for names in tracks.values()):
            raise ValueError("Engine config must declare available tracks for each mode.")
        if not isinstance(config["label"], Mapping) or not {"fr", "en"}.issubset(config["label"]):
            raise ValueError("Engine config must include French and English labels.")
        if not isinstance(config["parameters"], Mapping):
            raise ValueError("Engine config must declare its processing parameters.")
        self._configs[engine_id] = dict(config)

    def register_alias(self, alias: str, engine_id: str) -> None:
        if not alias or alias in self._configs or alias in self._aliases:
            raise ValueError(f"Invalid or duplicate separation engine alias: {alias!r}")
        if engine_id not in self._configs:
            raise ValueError(f"Unknown target separation engine: {engine_id!r}")
        self._aliases[alias] = engine_id

    def normalize(self, engine_id: str) -> str:
        return self._aliases.get(engine_id, engine_id)

    def get(self, engine_id: str) -> dict[str, object]:
        canonical = self.normalize(engine_id)
        try:
            return self._configs[canonical]
        except KeyError as exc:
            raise KeyError(f"Unknown separation engine: {engine_id!r}") from exc

    @property
    def configs(self) -> dict[str, dict[str, object]]:
        return self._configs

    @property
    def aliases(self) -> dict[str, str]:
        return self._aliases

    @property
    def supported_ids(self) -> frozenset[str]:
        return frozenset((*self._configs, *self._aliases))


def _demucs_config(model: str, segment: str, overlap: str, french: str, english: str) -> dict[str, object]:
    return {
        "model": model,
        "segment": segment,
        "overlap": overlap,
        "label": {"fr": french, "en": english},
        "devices": ("cpu", "cuda"),
        "tracksByMode": {
            "simple": ("vocals", "accompaniment"),
            "detailed": ("vocals", "drums", "bass", "other"),
        },
        "selectable": True,
        "parameters": {"segment": segment, "overlap": overlap, "shifts": "0", "jobs": "1"},
    }


ENGINE_REGISTRY = EngineRegistry()
for _engine_id, _config in {
    "mdx": _demucs_config("mdx", "4", "0.1", "MDX · rapide sur CPU", "MDX · fast on CPU"),
    # Shorter windows trade a little separation quality for faster CPU runs.
    "mdx_fast": _demucs_config("mdx", "2", "0.05", "MDX rapide · fenêtres courtes", "MDX Fast · short segments"),
    "mdx_extra": _demucs_config("mdx_extra", "4", "0.1", "MDX Extra · modèle alternatif", "MDX Extra · alternate model"),
    "mdx_extra_fast": _demucs_config("mdx_extra", "2", "0.05", "MDX Extra rapide · fenêtres courtes", "MDX Extra Fast · short segments"),
    "htdemucs": _demucs_config("htdemucs", "6", "0.15", "HTDemucs · polyvalent", "HTDemucs · versatile"),
    "htdemucs_fast": _demucs_config("htdemucs", "4", "0.05", "HTDemucs rapide · fenêtres courtes", "HTDemucs Fast · short segments"),
    "htdemucs_ft": _demucs_config("htdemucs_ft", "6", "0.15", "HTDemucs FT · plus précis, plus lent", "HTDemucs FT · higher precision, slower"),
    # Official alternate checkpoint; unlike the quantized MDX models, it does
    # not require DiffQ at runtime.
    "hdemucs_mmi": _demucs_config("hdemucs_mmi", "6", "0.1", "HDemucs MMI · modèle alternatif", "HDemucs MMI · alternate model"),
    # Keep the six-stem model hidden until the API and project library support its mode.
    "htdemucs_6s": {
        **_demucs_config("htdemucs_6s", "6", "0.1", "HTDemucs 6 pistes · expérimental", "HTDemucs 6-stem · experimental"),
        "tracksByMode": {"six_stems": ("vocals", "drums", "bass", "guitar", "piano", "other")},
        "selectable": False,
    },
}.items():
    ENGINE_REGISTRY.register(_engine_id, _config)

ENGINE_REGISTRY.register_alias("fast", "mdx")
ENGINE_REGISTRY.register_alias("studio", "htdemucs")

# Keep these names as compatibility views while callers migrate to the registry.
ENGINE_CONFIGS = ENGINE_REGISTRY.configs
ENGINE_ALIASES = ENGINE_REGISTRY.aliases
SUPPORTED_ENGINES = ENGINE_REGISTRY.supported_ids


def normalize_engine(engine: str) -> str:
    """Map previous Fast/Studio project values to their current model IDs."""
    return ENGINE_REGISTRY.normalize(engine)
