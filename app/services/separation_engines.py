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
        self._configs: dict[str, dict[str, str]] = {}
        self._aliases: dict[str, str] = {}

    def register(self, engine_id: str, config: Mapping[str, str]) -> None:
        if not engine_id or engine_id in self._configs or engine_id in self._aliases:
            raise ValueError(f"Invalid or duplicate separation engine ID: {engine_id!r}")
        if not config.get("model"):
            raise ValueError("An engine config must identify its model.")
        self._configs[engine_id] = dict(config)

    def register_alias(self, alias: str, engine_id: str) -> None:
        if not alias or alias in self._configs or alias in self._aliases:
            raise ValueError(f"Invalid or duplicate separation engine alias: {alias!r}")
        if engine_id not in self._configs:
            raise ValueError(f"Unknown target separation engine: {engine_id!r}")
        self._aliases[alias] = engine_id

    def normalize(self, engine_id: str) -> str:
        return self._aliases.get(engine_id, engine_id)

    def get(self, engine_id: str) -> dict[str, str]:
        canonical = self.normalize(engine_id)
        try:
            return self._configs[canonical]
        except KeyError as exc:
            raise KeyError(f"Unknown separation engine: {engine_id!r}") from exc

    @property
    def configs(self) -> dict[str, dict[str, str]]:
        return self._configs

    @property
    def aliases(self) -> dict[str, str]:
        return self._aliases

    @property
    def supported_ids(self) -> frozenset[str]:
        return frozenset((*self._configs, *self._aliases))


ENGINE_REGISTRY = EngineRegistry()
for _engine_id, _config in {
    "mdx": {"model": "mdx", "segment": "4", "overlap": "0.1"},
    # Shorter windows trade a little separation quality for faster CPU runs.
    "mdx_fast": {"model": "mdx", "segment": "2", "overlap": "0.05"},
    "mdx_extra": {"model": "mdx_extra", "segment": "4", "overlap": "0.1"},
    "mdx_extra_fast": {"model": "mdx_extra", "segment": "2", "overlap": "0.05"},
    "htdemucs": {"model": "htdemucs", "segment": "6", "overlap": "0.15"},
    "htdemucs_fast": {"model": "htdemucs", "segment": "4", "overlap": "0.05"},
    "htdemucs_ft": {"model": "htdemucs_ft", "segment": "6", "overlap": "0.15"},
    # Official alternate checkpoint; unlike the quantized MDX models, it does
    # not require DiffQ at runtime.
    "hdemucs_mmi": {"model": "hdemucs_mmi", "segment": "6", "overlap": "0.1"},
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
