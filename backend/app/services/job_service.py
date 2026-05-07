from __future__ import annotations

import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Callable


@dataclass
class Job:
    id: str
    type: str
    status: str
    progress: float
    message: str
    created_at: datetime
    updated_at: datetime
    result: dict[str, Any] | None = None
    error: str | None = None
    cancel_event: threading.Event = field(default_factory=threading.Event)


class JobStore:
    def __init__(self, max_workers: int = 2):
        self._jobs: dict[str, Job] = {}
        self._lock = threading.Lock()
        self._executor = ThreadPoolExecutor(max_workers=max_workers, thread_name_prefix="gandharva-jobs")

    def create(
        self,
        job_type: str,
        fn: Callable[[Callable[[float, str], None], threading.Event], dict[str, Any]],
        on_complete: Callable[[Job], None] | None = None,
    ) -> Job:
        now = datetime.now(timezone.utc)
        job = Job(
            id=str(uuid.uuid4()),
            type=job_type,
            status="queued",
            progress=0.0,
            message="queued",
            created_at=now,
            updated_at=now,
        )

        with self._lock:
            self._jobs[job.id] = job

        self._executor.submit(self._run, job.id, fn, on_complete)
        return job

    def _run(
        self,
        job_id: str,
        fn: Callable[[Callable[[float, str], None], threading.Event], dict[str, Any]],
        on_complete: Callable[[Job], None] | None,
    ) -> None:
        job = self.get(job_id)
        if job is None:
            return

        def progress(value: float, message: str) -> None:
            with self._lock:
                j = self._jobs[job_id]
                j.progress = max(0.0, min(1.0, value))
                j.message = message
                j.updated_at = datetime.now(timezone.utc)

        with self._lock:
            current = self._jobs[job_id]
            current.status = "running"
            current.message = "running"
            current.updated_at = datetime.now(timezone.utc)

        try:
            result = fn(progress, job.cancel_event)
            with self._lock:
                current = self._jobs[job_id]
                if current.cancel_event.is_set() and current.status != "completed":
                    current.status = "cancelled"
                    current.message = "cancelled"
                    current.progress = 1.0
                else:
                    current.status = "completed"
                    current.message = "completed"
                    current.progress = 1.0
                    current.result = result
                current.updated_at = datetime.now(timezone.utc)
        except Exception as ex:
            with self._lock:
                current = self._jobs[job_id]
                if current.cancel_event.is_set() or str(ex).lower() == "cancelled":
                    current.status = "cancelled"
                    current.message = "cancelled"
                else:
                    current.status = "failed"
                    current.message = "failed"
                    current.error = str(ex)
                current.updated_at = datetime.now(timezone.utc)
        finally:
            if on_complete:
                try:
                    snapshot = self.get(job_id)
                    if snapshot is not None:
                        on_complete(snapshot)
                except Exception:
                    pass

    def get(self, job_id: str) -> Job | None:
        with self._lock:
            return self._jobs.get(job_id)

    def cancel(self, job_id: str) -> Job | None:
        with self._lock:
            job = self._jobs.get(job_id)
            if not job:
                return None
            job.cancel_event.set()
            if job.status in {"queued", "running"}:
                job.status = "cancelled"
                job.message = "cancellation requested"
                job.updated_at = datetime.now(timezone.utc)
            return job


job_store = JobStore()
