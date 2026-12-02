from __future__ import annotations

import json
import math
import os
import re
import shutil
import stat
import tempfile
import threading
from collections.abc import Callable
from contextlib import suppress
from pathlib import Path

from fastapi import HTTPException

from ..config import LIBRARY, MAX_MANIFEST_BYTES
from ..errors import ErrorCode, StudioError
from .separation_engines import SUPPORTED_ENGINES, normalize_engine

_MANIFEST_LOCK = threading.RLock()


def is_direct_storage_path(path: Path) -> bool:
    """Refuse paths redirected through a symbolic link or Windows junction."""
    try:
        if path.resolve() != path.absolute():
            return False
        try:
            info = path.lstat()
        except FileNotFoundError:
            return True
        reparse_flag = getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0x400)
        return not stat.S_ISLNK(info.st_mode) and not (
            getattr(info, "st_file_attributes", 0) & reparse_flag
        )
    except (OSError, RuntimeError):
        return False


def require_direct_storage_path(path: Path) -> None:
    if not is_direct_storage_path(path):
        raise StudioError(ErrorCode.DISK, messages=(
            "Le stockage est inaccessible ou redirigé. Vérifiez le dossier local d’AudioSplit Studio.",
            "Storage is inaccessible or redirected. Check the local AudioSplit Studio folder.",
        ), technical=f"Could not verify local storage path: {path}")


def is_storage_file(path: Path) -> bool:
    return is_direct_storage_path(path) and path.is_file()


def clear_directory_children(directory: Path, allowed_name: Callable[[str], bool]) -> int:
    """Remove generated cache directories and leave unrelated files untouched."""
    require_direct_storage_path(directory)
    if not directory.exists():
        directory.mkdir(parents=True, exist_ok=True)
        return 0
    removed = 0
    for child in directory.iterdir():
        if not allowed_name(child.name) or not is_direct_storage_path(child) or not child.is_dir():
            continue
        if remove_direct_child_directory(directory, child):
            removed += 1
    return removed


def remove_direct_child_directory(parent: Path, child: Path, *, ignore_errors: bool = False) -> bool:
    """Remove a verified direct child directory without following redirects."""
    require_direct_storage_path(parent)
    require_direct_storage_path(child)
    if child.parent != parent or not child.is_dir():
        return False
    shutil.rmtree(child, ignore_errors=ignore_errors)
    return True


def localized(language: str, french: str, english: str) -> str:
    """Return the API message matching the interface language."""
    return english if language.lower().startswith("en") else french


def _read_json_file(path: Path) -> tuple[dict, bytes]:
    require_direct_storage_path(path)
    with path.open("rb") as source:
        encoded = source.read(MAX_MANIFEST_BYTES + 1)
    if len(encoded) > MAX_MANIFEST_BYTES:
        raise ValueError("metadata exceeds the size limit")
    payload = json.loads(encoded.decode("utf-8"))
    if not isinstance(payload, dict):
        raise ValueError("metadata is not a JSON object")
    return payload, encoded


def read_json(path: Path, *, validate: Callable[[dict], None] | None = None, recover: bool = True) -> dict:
    failure = None
    with _MANIFEST_LOCK:
        require_direct_storage_path(path)
        candidates = (path, path.with_suffix(path.suffix + ".bak")) if recover else (path,)
        for candidate in candidates:
            try:
                payload, encoded = _read_json_file(candidate)
                if validate is not None:
                    validate(payload)
            except (FileNotFoundError, ValueError, HTTPException) as exc:
                failure = exc
                continue
            if candidate != path:
                # Restore only a validated backup and preserve its exact bytes.
                temporary = _write_manifest_temp(path, encoded, ".tmp")
                try:
                    os.replace(temporary, path)
                finally:
                    with suppress(OSError):
                        temporary.unlink(missing_ok=True)
            return payload
    raise StudioError(ErrorCode.FILE, status=500, messages=(
        "Les données du projet et leur copie de secours sont illisibles.",
        "The project data and its backup are unreadable.",
    ), technical=f"Could not read the local manifest: {path}") from failure


def write_json_atomic(path: Path, payload: dict, keep_backup: bool = True) -> None:
    """Flush complete primary and backup files before replacing either on disk."""
    encoded = json.dumps(payload, ensure_ascii=False, indent=2, allow_nan=False).encode("utf-8")
    if len(encoded) > MAX_MANIFEST_BYTES:
        raise HTTPException(413, "The project manifest exceeds the supported size.")
    with _MANIFEST_LOCK:
        require_direct_storage_path(path)
        temporary = _write_manifest_temp(path, encoded, ".tmp")
        try:
            if keep_backup:
                try:
                    _, previous = _read_json_file(path)
                except (FileNotFoundError, ValueError):
                    # A missing or corrupt primary must never overwrite a good backup.
                    previous = None
                if previous is not None:
                    backup = path.with_suffix(path.suffix + ".bak")
                    require_direct_storage_path(backup)
                    backup_temporary = _write_manifest_temp(path, previous, ".bak.tmp")
                    try:
                        os.replace(backup_temporary, backup)
                    finally:
                        with suppress(OSError):
                            backup_temporary.unlink(missing_ok=True)
            os.replace(temporary, path)
        finally:
            with suppress(OSError):
                temporary.unlink(missing_ok=True)


def _write_manifest_temp(path: Path, encoded: bytes, suffix: str) -> Path:
    fd, filename = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.", suffix=suffix)
    temporary = Path(filename)
    try:
        with os.fdopen(fd, "wb") as target:
            target.write(encoded)
            target.flush()
            os.fsync(target.fileno())
    except BaseException:
        with suppress(OSError):
            temporary.unlink(missing_ok=True)
        raise
    return temporary


def validate_project_state(payload: dict) -> None:
    """Reject malformed or oversized mixer state before it reaches a manifest."""
    allowed_tracks = {"vocals", "accompaniment", "drums", "bass", "guitar", "piano", "other"}
    try:
        serialized_size = len(json.dumps(payload, ensure_ascii=False, allow_nan=False).encode("utf-8"))
    except (TypeError, ValueError):
        raise HTTPException(400, "Project state contains values that cannot be saved.") from None
    if serialized_size > 2_000_000:
        raise HTTPException(413, "Project mixer settings are too large.")

    settings = payload.get("settings", {})
    effects = payload.get("effects", {})
    automation = payload.get("automation", {})
    smoothing = payload.get("smoothing", {})
    if not all(isinstance(value, dict) for value in (settings, effects, automation, smoothing)):
        raise HTTPException(400, "Project settings, effects, automation, and smoothing must be JSON objects.")

    if set(smoothing) - {"enabled", "intensity", "preserveClarity", "preserveTransients"}:
        raise HTTPException(400, "Project contains unknown smoothing settings.")
    if "enabled" in smoothing and not isinstance(smoothing["enabled"], bool):
        raise HTTPException(400, "Invalid smoothing enabled value in project settings.")
    if "intensity" in smoothing:
        intensity = smoothing["intensity"]
        if isinstance(intensity, bool) or not isinstance(intensity, (int, float)) or not 0 <= intensity <= 100:
            raise HTTPException(400, "Invalid smoothing intensity in project settings.")
    for key in ("preserveClarity", "preserveTransients"):
        if key in smoothing and not isinstance(smoothing[key], bool):
            raise HTTPException(400, f"Invalid {key} value in project smoothing settings.")

    for track, values in settings.items():
        if track not in allowed_tracks or not isinstance(values, dict):
            raise HTTPException(400, "Project contains invalid track settings.")
        if set(values) - {"volume", "pan", "muted", "solo"}:
            raise HTTPException(400, "Project contains unknown track settings.")
        for key, low, high in (("volume", 0, 150), ("pan", -100, 100)):
            value = values.get(key)
            if value is not None:
                if isinstance(value, bool):
                    raise HTTPException(400, f"Invalid {key} value in project settings.")
                try:
                    numeric = float(value)
                except (TypeError, ValueError):
                    raise HTTPException(400, f"Invalid {key} value in project settings.") from None
                if not (-float("inf") < numeric < float("inf")) or not low <= numeric <= high:
                    raise HTTPException(400, f"Invalid {key} value in project settings.")
        if "muted" in values and not isinstance(values["muted"], bool):
            raise HTTPException(400, "Invalid mute value in project settings.")
        if "solo" in values and not isinstance(values["solo"], bool):
            raise HTTPException(400, "Invalid solo value in project settings.")

    effect_keys = {"saturation", "bassBoost", "compressor", "eqLow", "eqMid", "eqHigh", "reverb", "delay", "highPass", "lowPass", "width", "ducking", "chorus", "flanger", "phaser", "tremolo", "bitcrusher", "gate", "deEsser", "limiter", "exciter"}
    automation_effects = {"eq", "filters", "compressor", "reverb", "delay", "width", "ducking", "saturation", "bassBoost", "chorus", "flanger", "phaser", "tremolo", "bitcrusher", "gate", "deEsser", "limiter", "exciter"}
    for track, values in effects.items():
        if track not in allowed_tracks or not isinstance(values, dict):
            raise HTTPException(400, "Project contains invalid track effects.")
        for key, value in values.items():
            if key not in effect_keys or isinstance(value, bool) or not isinstance(value, (int, float)):
                raise HTTPException(400, "Project contains an invalid effect value.")
            low, high = (-12, 12) if key in {"eqLow", "eqMid", "eqHigh"} else (0, 200) if key == "width" else (0, 100)
            if not (-float("inf") < value < float("inf")) or not low <= value <= high:
                raise HTTPException(400, "Project contains an out-of-range effect value.")

    for track, state in automation.items():
        if track not in allowed_tracks or not isinstance(state, dict) or not isinstance(state.get("points", []), list):
            raise HTTPException(400, "Project contains invalid pan automation.")
        if set(state) - {"points", "selected", "lanes", "activeLane", "activeEffects", "spatial3d"}:
            raise HTTPException(400, "Project contains unknown pan automation settings.")
        spatial = state.get("spatial3d")
        if spatial is not None:
            options = {"speed": (0.5, 4), "intensity": (0.6, 1.8), "gainDb": (-6, 6),
                       "stereoFocus": (0, 1), "transition": (0, 1)}
            if (not isinstance(spatial, dict) or spatial.get("enabled") is not True
                    or set(spatial) - {"enabled", "phase", "waypoints", "bends", *options}):
                raise HTTPException(400, "Project contains invalid spatial audio settings.")
            phase = spatial.get("phase")
            if isinstance(phase, bool):
                raise HTTPException(400, "Project contains invalid spatial audio settings.")
            try:
                phase = float(phase)
            except (TypeError, ValueError):
                raise HTTPException(400, "Project contains invalid spatial audio settings.") from None
            if not math.isfinite(phase) or not 0 <= phase <= 1:
                raise HTTPException(400, "Project contains invalid spatial audio settings.")
            for option, (low, high) in options.items():
                if option not in spatial:
                    continue
                value = spatial[option]
                if isinstance(value, bool) or not isinstance(value, (int, float)) or not low <= value <= high:
                    raise HTTPException(400, "Project contains invalid spatial audio settings.")
            waypoints = spatial.get("waypoints")
            if waypoints is not None:
                if not isinstance(waypoints, list) or not 1 <= len(waypoints) <= 5:
                    raise HTTPException(400, "Project contains invalid spatial audio waypoints.")
                for waypoint in waypoints:
                    if not isinstance(waypoint, dict) or set(waypoint) != {"x", "y", "z"}:
                        raise HTTPException(400, "Project contains invalid spatial audio waypoints.")
                    for axis in ("x", "y", "z"):
                        coordinate = waypoint.get(axis)
                        if isinstance(coordinate, bool):
                            raise HTTPException(400, "Project contains invalid spatial audio waypoints.")
                        try:
                            coordinate = float(coordinate)
                        except (TypeError, ValueError):
                            raise HTTPException(400, "Project contains invalid spatial audio waypoints.") from None
                        if not math.isfinite(coordinate) or not -1 <= coordinate <= 1:
                            raise HTTPException(400, "Project contains invalid spatial audio waypoints.")
            bends = spatial.get("bends")
            if bends is not None:
                if not isinstance(bends, list) or not isinstance(waypoints, list) or len(bends) != len(waypoints):
                    raise HTTPException(400, "Project contains invalid spatial audio curve settings.")
                for bend in bends:
                    if not isinstance(bend, dict) or set(bend) != {"x", "y", "z"}:
                        raise HTTPException(400, "Project contains invalid spatial audio curve settings.")
                    for axis in ("x", "y", "z"):
                        coordinate = bend.get(axis)
                        if isinstance(coordinate, bool):
                            raise HTTPException(400, "Project contains invalid spatial audio curve settings.")
                        try:
                            coordinate = float(coordinate)
                        except (TypeError, ValueError):
                            raise HTTPException(400, "Project contains invalid spatial audio curve settings.") from None
                        if not math.isfinite(coordinate) or not -0.7 <= coordinate <= 0.7:
                            raise HTTPException(400, "Project contains invalid spatial audio curve settings.")
        active_lane = state.get("activeLane", "pan")
        if not isinstance(active_lane, str) or active_lane not in {"pan", "volume", *effect_keys}:
            raise HTTPException(400, "Project contains an invalid active automation lane.")
        active_effects = state.get("activeEffects", [])
        if not isinstance(active_effects, list) or any(not isinstance(effect, str) or effect not in automation_effects for effect in active_effects) or len(active_effects) != len(set(active_effects)):
            raise HTTPException(400, "Project contains invalid active automation effects.")
        points = state.get("points", [])
        if len(points) > 10_000:
            raise HTTPException(400, "Project contains too many automation points.")
        previous_time = None
        for point in points:
            if not isinstance(point, dict) or set(point) != {"time", "pan"}:
                raise HTTPException(400, "Project contains an invalid automation point.")
            if isinstance(point.get("time"), bool) or isinstance(point.get("pan"), bool):
                raise HTTPException(400, "Project contains an invalid automation point.")
            try:
                time_value, pan_value = float(point["time"]), float(point["pan"])
            except (KeyError, TypeError, ValueError):
                raise HTTPException(400, "Project contains an invalid automation point.") from None
            if not (0 <= time_value < float("inf") and -100 <= pan_value <= 100):
                raise HTTPException(400, "Project contains an out-of-range automation point.")
            if previous_time is not None and time_value <= previous_time:
                raise HTTPException(400, "Automation points must be ordered by time.")
            previous_time = time_value
        selected = state.get("selected", 0)
        if isinstance(selected, bool) or not isinstance(selected, int) or (points and not 0 <= selected < len(points)) or (not points and selected != 0):
            raise HTTPException(400, "Project contains an invalid automation selection.")
        lanes = state.get("lanes", {})
        lane_keys = {"volume", *effect_keys}
        if not isinstance(lanes, dict) or set(lanes) - lane_keys:
            raise HTTPException(400, "Project contains invalid parameter automation.")
        for parameter, lane_points in lanes.items():
            if not isinstance(lane_points, list) or len(lane_points) > 10_000:
                raise HTTPException(400, "Project contains too many parameter automation points.")
            low, high = (-12, 12) if parameter in {"eqLow", "eqMid", "eqHigh"} else (0, 200)
            previous_time = None
            for point in lane_points:
                if not isinstance(point, dict) or set(point) != {"time", "value"} or isinstance(point.get("time"), bool) or isinstance(point.get("value"), bool):
                    raise HTTPException(400, "Project contains an invalid parameter automation point.")
                try:
                    time_value, value = float(point["time"]), float(point["value"])
                except (KeyError, TypeError, ValueError):
                    raise HTTPException(400, "Project contains an invalid parameter automation point.") from None
                if not (0 <= time_value < float("inf") and low <= value <= high):
                    raise HTTPException(400, "Project contains an out-of-range parameter automation point.")
                if previous_time is not None and time_value <= previous_time:
                    raise HTTPException(400, "Parameter automation points must be ordered by time.")
                previous_time = time_value


def strip_transient_automation_fields(payload: dict) -> dict:
    """Drop UI-only automation metadata before persisting project state."""
    if not isinstance(payload, dict):
        return payload
    automation = payload.get("automation")
    if not isinstance(automation, dict):
        return payload
    allowed = {"points", "selected", "lanes", "activeLane", "activeEffects", "spatial3d"}
    cleaned = {
        track: ({key: value for key, value in state.items() if key in allowed} if isinstance(state, dict) else state)
        for track, state in automation.items()
    }
    return {**payload, "automation": cleaned}


def validate_mix_transform(payload: dict | None) -> dict:
    """Validate persisted tempo and pitch settings independently of audio files."""
    if payload is None:
        payload = {}
    if not isinstance(payload, dict) or set(payload) - {"tempoRatio", "pitchSemitones", "pitchTrack", "sourceBpm", "targetBpm", "sourceKey", "targetKey"}:
        raise HTTPException(400, "Project contains invalid tempo or pitch settings.")
    values = {}
    for key, default, low, high in (("tempoRatio", 1, 0.5, 2), ("pitchSemitones", 0, -12, 12)):
        value = payload.get(key, default)
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or not low <= value <= high:
            raise HTTPException(400, f"Project contains an invalid {key} value.")
        values[key] = float(value) if key == "tempoRatio" else int(value)
    for key in ("sourceBpm", "targetBpm"):
        value = payload.get(key)
        if value is not None and (isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or not 40 <= value <= 240):
            raise HTTPException(400, f"Project contains an invalid {key} value.")
        values[key] = float(value) if value is not None else None
    valid_keys = {f"{note} {mode}" for note in ("C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B") for mode in ("major", "minor")}
    for key in ("sourceKey", "targetKey"):
        value = payload.get(key)
        if value is not None and (not isinstance(value, str) or value not in valid_keys):
            raise HTTPException(400, f"Project contains an invalid {key} value.")
        values[key] = value
    pitch_track = payload.get("pitchTrack")
    if pitch_track is not None and (not isinstance(pitch_track, str) or pitch_track not in {"vocals", "accompaniment", "drums", "bass", "other"}):
        raise HTTPException(400, "Project contains an invalid pitchTrack value.")
    values["pitchTrack"] = pitch_track
    return values


def safe_id(value: str) -> bool:
    return isinstance(value, str) and bool(re.fullmatch(r"[0-9a-f]{32}", value))


def validate_folder_manifest(payload: dict, folder_dir: Path) -> None:
    folder_id, name, created_at = payload.get("id"), payload.get("name"), payload.get("createdAt")
    if not isinstance(folder_id, str) or not safe_id(folder_id) or folder_id != folder_dir.name:
        raise HTTPException(500, "Local folder metadata has an invalid identifier.")
    if not isinstance(name, str) or not name.strip() or len(name) > 80:
        raise HTTPException(500, "Local folder metadata has an invalid name.")
    if not isinstance(created_at, str) or not created_at:
        raise HTTPException(500, "Local folder metadata has an invalid creation date.")


def validate_project_manifest(payload: dict, project_dir: Path, folder_id: str) -> None:
    project_id = payload.get("id")
    if not isinstance(project_id, str) or not safe_id(project_id) or project_id != project_dir.name:
        raise HTTPException(500, "Local project metadata has an invalid identifier.")
    if payload.get("folderId") != folder_id:
        raise HTTPException(500, "Local project metadata has an invalid folder reference.")
    name, source_name = payload.get("name"), payload.get("sourceName", "")
    if not isinstance(name, str) or not name.strip() or len(name) > 120:
        raise HTTPException(500, "Local project metadata has an invalid name.")
    if not isinstance(source_name, str) or len(source_name) > 1024:
        raise HTTPException(500, "Local project metadata has an invalid source filename.")
    mode, engine, stems = payload.get("mode"), payload.get("engine"), payload.get("stems")
    if not isinstance(mode, str) or mode not in {"simple", "detailed", "six_stems"} or not isinstance(engine, str) or engine not in SUPPORTED_ENGINES:
        raise HTTPException(500, "Local project metadata has invalid separation settings.")
    expected_stems = {
        "simple": {"vocals", "accompaniment"},
        "detailed": {"vocals", "drums", "bass", "other"},
        "six_stems": {"vocals", "drums", "bass", "guitar", "piano", "other"},
    }[mode]
    if not isinstance(stems, list) or any(not isinstance(stem, str) for stem in stems) or len(stems) != len(expected_stems) or set(stems) != expected_stems:
        raise HTTPException(500, "Local project metadata has an invalid stem list.")
    for field in ("createdAt", "updatedAt"):
        if not isinstance(payload.get(field), str) or not payload[field]:
            raise HTTPException(500, f"Local project metadata has an invalid {field} value.")
    schema_version = payload.get("schemaVersion", 1)
    if isinstance(schema_version, bool) or schema_version != 1:
        raise HTTPException(500, "Local project metadata uses an unsupported schema version.")
    try:
        validate_project_state({key: payload.get(key, {}) for key in ("settings", "effects", "automation", "smoothing")})
        validate_mix_transform(payload.get("transform", {}))
    except HTTPException as exc:
        raise HTTPException(500, "Local project mixer settings are invalid.") from exc


def read_folder_manifest(folder: Path) -> dict:
    return read_json(folder / "folder.json", validate=lambda payload: validate_folder_manifest(payload, folder))


def read_project_manifest(directory: Path, *, expected_id: str | None = None, recover: bool = True) -> dict:
    project_id = Path(expected_id) if expected_id is not None else directory
    manifest = read_json(
        directory / "project.json", recover=recover,
        validate=lambda payload: validate_project_manifest(payload, project_id, directory.parent.parent.name),
    )
    # Old Fast/Studio projects keep loading while the app uses canonical IDs internally.
    manifest["engine"] = normalize_engine(manifest["engine"])
    return manifest


def has_manifest(path: Path) -> bool:
    return is_storage_file(path) or is_storage_file(path.with_suffix(path.suffix + ".bak"))


def folder_path(folder_id: str) -> Path:
    if not safe_id(folder_id):
        raise HTTPException(404, "Folder not found.")
    require_direct_storage_path(LIBRARY)
    path = LIBRARY / folder_id
    if not is_direct_storage_path(path) or not has_manifest(path / "folder.json"):
        raise HTTPException(404, "Folder not found.")
    read_folder_manifest(path)
    return path


def project_path(project_id: str) -> Path:
    if not safe_id(project_id):
        raise HTTPException(404, "Project not found.")
    require_direct_storage_path(LIBRARY)
    for folder in LIBRARY.iterdir():
        if not safe_id(folder.name) or not is_direct_storage_path(folder):
            continue
        projects = folder / "projects"
        if not is_direct_storage_path(projects) or not projects.is_dir():
            continue
        candidate = projects / project_id
        if is_direct_storage_path(candidate) and candidate.is_dir() and has_manifest(candidate / "project.json"):
            read_project_manifest(candidate)
            return candidate
    raise HTTPException(404, "Project not found.")


