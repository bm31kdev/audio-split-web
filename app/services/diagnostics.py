from __future__ import annotations

import logging
import re
import threading
import time
from logging.handlers import RotatingFileHandler
from pathlib import Path
from uuid import uuid4

from ..config import ROOT

MAX_EVENT_CHARS = 16_000
MAX_VIEW_BYTES = 96 * 1024
_ANSI = re.compile(r"\x1b\[[0-?]*[ -/]*[@-~]")
_PATH = r"(?i:file:[/\\]+|[a-z]:[/\\]|\\\\|//|/(?!/))"
_QUOTED_PATH = re.compile(rf"(?P<quote>['\"]){_PATH}(?:(?!(?P=quote))[^\r\n])*(?P=quote)")
_BARE_PATH = re.compile(rf"(?:(?<![\w:/\\]){_PATH}|(?i:[a-z]:\\))[^\r\n]*")


def mask_paths(text: str) -> str:
    """Hide absolute paths, including paths with spaces and network shares."""
    text = _QUOTED_PATH.sub(lambda match: f"{match['quote']}[path]{match['quote']}", text)
    # An unquoted path can include spaces. Drop the rest of that line so
    # folder names that contain spaces cannot survive in a shared report.
    return _BARE_PATH.sub("[path]", text)


def _complete_tail(text: str, size: int) -> str:
    if len(text) <= size:
        return text
    # Do not start in the middle of a line, where a path could lose its prefix.
    return text[-size:].partition("\n")[2] or "[long line omitted]"


class _RotatingLogFile(RotatingFileHandler):
    def handleError(self, record):
        # Propagate a write failure so we do not return a reference that was never saved.
        raise


class TechnicalJournal:
    def __init__(self, directory: Path, *, max_bytes: int = 256 * 1024):
        self.path = directory / "diagnostics.log"
        self.max_bytes = max_bytes
        self.lock = threading.RLock()
        self.handler: RotatingFileHandler | None = None

    def record(self, code: str, operation: str, technical: str) -> str | None:
        reference = uuid4().hex[:12]
        # Strip terminal formatting and fold subprocess progress lines before
        # writing. Keep diagnostics separate from audio and project storage.
        clean = _complete_tail(_ANSI.sub("", technical).replace("\r\n", "\n").replace("\r", "\n"), MAX_EVENT_CHARS)
        with self.lock:
            try:
                if self.handler is None:
                    self.path.parent.mkdir(parents=True, exist_ok=True)
                    self.handler = _RotatingLogFile(self.path, maxBytes=self.max_bytes, backupCount=2, encoding="utf-8", errors="backslashreplace")
                    formatter = logging.Formatter("%(asctime)sZ [%(levelname)s] %(message)s", "%Y-%m-%dT%H:%M:%S")
                    formatter.converter = time.gmtime
                    self.handler.setFormatter(formatter)
                event = logging.LogRecord("audiosplit", logging.ERROR, "", 0, "%s · %s · %s\n%s", (reference, code, operation, clean), None)
                self.handler.handle(event)
            except OSError:
                # A full or read-only drive must not hide the original error.
                return None
        return reference

    def recent(self, *, redact: bool = True) -> str:
        entries = []
        with self.lock:
            for path in (self.path.with_suffix(".log.2"), self.path.with_suffix(".log.1"), self.path):
                try:
                    with path.open("rb") as stream:
                        stream.seek(0, 2)
                        offset = max(0, stream.tell() - MAX_VIEW_BYTES)
                        stream.seek(offset)
                        block = stream.read(MAX_VIEW_BYTES)
                except FileNotFoundError:
                    continue
                if offset:
                    block = block.partition(b"\n")[2]
                entries.append(block.decode("utf-8", errors="replace"))
        text = _complete_tail("".join(entries), MAX_VIEW_BYTES)
        return mask_paths(text) if redact else text

    def close(self) -> None:
        with self.lock:
            if self.handler:
                self.handler.close()
                self.handler = None


journal = TechnicalJournal(ROOT / "data" / "logs")
