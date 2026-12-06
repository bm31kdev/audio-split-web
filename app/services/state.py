import asyncio
from .job_registry import JobRegistry

# Process-local state is intentionally ephemeral; project data lives in JSON files.
demucs_semaphore = asyncio.Semaphore(1)
cache_operation_lock = asyncio.Lock()

# Job lifecycle metadata and process handles share one lock-protected registry.
job_registry = JobRegistry()
