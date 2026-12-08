import re
from pathlib import Path


VERSION_FILE = Path(__file__).with_name("VERSION")
APP_VERSION = VERSION_FILE.read_text(encoding="utf-8").strip()

if not re.fullmatch(r"\d+\.\d+\.\d+", APP_VERSION):
    raise RuntimeError(f"Invalid application version in {VERSION_FILE}: {APP_VERSION!r}")
