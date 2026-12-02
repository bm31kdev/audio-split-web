import os
from collections.abc import Mapping
from pathlib import Path

# Keep every runtime path relative to the repository so the launcher can run
# from any Windows PowerShell location.
ROOT = Path(__file__).resolve().parent.parent


def resolve_data_root(root: Path, environment: Mapping[str, str]) -> Path:
    """Use a per-user data location for installed builds, repo-local data in development."""
    if environment.get("AUDIOSPLIT_INSTALLED") == "1":
        local_app_data = environment.get("LOCALAPPDATA")
        if local_app_data:
            return Path(local_app_data) / "AudioSplit Studio" / "data"
    return root / "data"


DATA_ROOT = resolve_data_root(ROOT, os.environ)
JOBS = DATA_ROOT / "jobs"
UPLOADS = DATA_ROOT / "uploads"
LIBRARY = DATA_ROOT / "library"
ALLOWED = {".mp3", ".wav", ".flac", ".m4a", ".ogg"}
MAX_UPLOAD_BYTES = 512 * 1024 * 1024
MAX_MANIFEST_BYTES = 4 * 1024 * 1024
MAX_LIBRARY_BODY_BYTES = 2 * 1024 * 1024
MAX_AUDIO_DURATION_SECONDS = 15 * 60
MAX_DECODED_STEM_BYTES = 1024 * 1024 * 1024
MAX_CACHE_BYTES = 10 * 1024 * 1024 * 1024
MAX_LIBRARY_BYTES = 20 * 1024 * 1024 * 1024
MAX_PROJECT_ARCHIVE_BYTES = 2 * 1024 * 1024 * 1024
MIN_FREE_DISK_BYTES = 512 * 1024 * 1024
STEM_DELIVERY_LEASE_SECONDS = 300

for directory in (JOBS, UPLOADS, LIBRARY):
    directory.mkdir(parents=True, exist_ok=True)
