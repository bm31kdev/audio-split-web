"""Thread-safe lifecycle registry for in-process separation jobs.

The registry is deliberately process-local: audio files and project manifests
remain on disk, while transient process handles and progress are coordinated
under one lock.  A generation token prevents a late worker callback from
overwriting a newer run that reused the same request identifier.
"""

from __future__ import annotations

import threading
import time
from dataclasses import dataclass, field
from pathlib import Path
from subprocess import Popen
from typing import Any


TERMINAL_STATUSES = frozenset({"completed", "failed", "cancelled"})


@dataclass
class JobRecord:
    request_id: str
    generation: int = 0
    status: str = "queued"
    progress: int = 0
    source: Path | None = None
    stems: Path | None = None
    process: Popen | None = None
    cancel_requested: bool = False
    touched_at: float = field(default_factory=time.monotonic)
    expires_at: float | None = None
    metadata: dict[str, Any] = field(default_factory=dict)


class JobRegistry:
    """Lock-protected records shared by API and worker callbacks."""

    def __init__(self, *, max_records: int = 128, retention_seconds: float = 3600.0):
        self._lock = threading.RLock()
        self._records: dict[str, JobRecord] = {}
        self._artifacts: dict[str, tuple[Path, Path, str]] = {}
        self._deliveries: dict[str, tuple[set[str], float]] = {}
        self._max_records = max_records
        self._retention_seconds = retention_seconds

    def register(self, request_id: str, *, status: str = "queued") -> JobRecord:
        with self._lock:
            previous = self._records.get(request_id)
            if previous and previous.process and previous.process.poll() is None:
                previous.cancel_requested = True
                try:
                    previous.process.kill()
                except OSError:
                    pass
            generation = previous.generation + 1 if previous else 1
            record = JobRecord(request_id=request_id, generation=generation, status=status)
            self._records[request_id] = record
            self._prune_locked()
            return self._copy(record)

    def get(self, request_id: str) -> JobRecord | None:
        with self._lock:
            record = self._records.get(request_id)
            return self._copy(record) if record else None

    def update(self, request_id: str, *, generation: int | None = None, **values: Any) -> bool:
        with self._lock:
            record = self._records.get(request_id)
            if record is None or (generation is not None and record.generation != generation):
                return False
            for key, value in values.items():
                if hasattr(record, key):
                    setattr(record, key, value)
                else:
                    record.metadata[key] = value
            record.touched_at = time.monotonic()
            if record.status in TERMINAL_STATUSES:
                record.expires_at = record.touched_at + self._retention_seconds
            return True

    def request_cancel(self, request_id: str) -> tuple[JobRecord | None, Popen | None]:
        with self._lock:
            record = self._records.get(request_id)
            if record is None:
                return None, None
            record.cancel_requested = True
            record.touched_at = time.monotonic()
            return self._copy(record), record.process

    def is_cancel_requested(self, request_id: str, *, generation: int | None = None) -> bool:
        with self._lock:
            record = self._records.get(request_id)
            return bool(record and (generation is None or record.generation == generation) and record.cancel_requested)

    def clear_cancel(self, request_id: str, *, generation: int | None = None) -> bool:
        return self.update(request_id, generation=generation, cancel_requested=False)

    def set_process(self, request_id: str, process: Popen | None, *, generation: int | None = None) -> bool:
        return self.update(request_id, generation=generation, process=process)

    def set_artifacts(self, request_id: str, *, source: Path, stems: Path, generation: int | None = None) -> bool:
        return self.update(request_id, generation=generation, source=source, stems=stems)

    def set_job_artifacts(self, job_id: str, request_id: str, *, source: Path, stems: Path) -> None:
        with self._lock:
            self._artifacts[job_id] = (source, stems, request_id)

    def get_job_artifacts(self, job_id: str) -> tuple[Path, Path, str] | None:
        with self._lock:
            return self._artifacts.get(job_id)

    def set_delivery(self, job_id: str, stems: set[str], expires_at: float) -> None:
        with self._lock:
            self._deliveries[job_id] = (set(stems), expires_at)

    def has_deliveries(self) -> bool:
        with self._lock:
            return bool(self._deliveries)

    def acknowledge_delivery(self, job_id: str, stem: str) -> None:
        with self._lock:
            lease = self._deliveries.get(job_id)
            if lease is None:
                return
            remaining, expires_at = lease
            remaining.discard(stem)
            if remaining:
                self._deliveries[job_id] = (remaining, expires_at)
            else:
                self._deliveries.pop(job_id, None)

    def expire_deliveries(self, now: float | None = None) -> list[str]:
        with self._lock:
            current = time.monotonic() if now is None else now
            expired = [job_id for job_id, (_, expires_at) in self._deliveries.items() if expires_at <= current]
            for job_id in expired:
                self._deliveries.pop(job_id, None)
            return expired

    def active(self) -> list[JobRecord]:
        with self._lock:
            return [self._copy(record) for record in self._records.values() if record.status not in TERMINAL_STATUSES]

    def has_active(self, statuses: set[str] | frozenset[str] | None = None) -> bool:
        with self._lock:
            return any(
                record.status not in TERMINAL_STATUSES
                and (statuses is None or record.status in statuses)
                for record in self._records.values()
            )

    def all(self) -> list[JobRecord]:
        with self._lock:
            return [self._copy(record) for record in self._records.values()]

    def snapshot(self) -> dict[str, dict[str, Any]]:
        """Return a diagnostic-safe snapshot without exposing process handles."""
        with self._lock:
            return {
                record.request_id: {
                    "generation": record.generation,
                    "status": record.status,
                    "progress": record.progress,
                    "cancelRequested": record.cancel_requested,
                    "touchedAt": record.touched_at,
                }
                for record in self._records.values()
            }

    def clear(self) -> None:
        with self._lock:
            self._records.clear()
            self._artifacts.clear()
            self._deliveries.clear()

    def prune(self) -> None:
        with self._lock:
            self._prune_locked()

    def _prune_locked(self) -> None:
        now = time.monotonic()
        expired = [key for key, record in self._records.items() if record.expires_at is not None and record.expires_at <= now]
        for key in expired:
            self._records.pop(key, None)
        if len(self._records) <= self._max_records:
            return
        candidates = sorted(
            (record for record in self._records.values() if record.status in TERMINAL_STATUSES),
            key=lambda record: record.touched_at,
        )
        for record in candidates:
            if len(self._records) <= self._max_records:
                break
            self._records.pop(record.request_id, None)

    @staticmethod
    def _copy(record: JobRecord) -> JobRecord:
        return JobRecord(
            request_id=record.request_id,
            generation=record.generation,
            status=record.status,
            progress=record.progress,
            source=record.source,
            stems=record.stems,
            process=record.process,
            cancel_requested=record.cancel_requested,
            touched_at=record.touched_at,
            expires_at=record.expires_at,
            metadata=dict(record.metadata),
        )
