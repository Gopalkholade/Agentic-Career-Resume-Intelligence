from __future__ import annotations

import hashlib
import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Any, cast

from sqlalchemy import CursorResult, delete, desc, select

from .database import Database
from .models import Artifact, Trace, TraceEvent, WorkspaceSession, utcnow


@dataclass(frozen=True)
class TraceRecord:
    trace_id: str
    job_source: str
    status: str
    approval_status: str
    created_at: datetime
    updated_at: datetime


@dataclass(frozen=True)
class SessionRecord:
    id: str
    title: str
    company: str
    role: str
    trace_id: str | None
    snapshot: dict[str, Any]
    created_at: datetime
    updated_at: datetime


@dataclass(frozen=True)
class ArtifactRecord:
    id: str
    trace_id: str | None
    backend: str
    object_key: str
    content_type: str
    size: int
    sha256: str


class Repository:
    def __init__(self, database: Database) -> None:
        self._database = database

    # ------------------------------------------------------------------
    # Traces and events
    # ------------------------------------------------------------------
    async def ensure_trace(self, trace_id: str, job_source: str) -> TraceRecord:
        async with self._database.session() as session:
            trace = await session.get(Trace, trace_id)
            if trace is None:
                trace = Trace(trace_id=trace_id, job_source=job_source)
                session.add(trace)
            else:
                trace.job_source = job_source
            await session.flush()
            return self._trace_record(trace)

    async def record_event(self, trace_id: str, event: dict[str, Any]) -> None:
        async with self._database.session() as session:
            session.add(TraceEvent(trace_id=trace_id, event=event))

    async def update_trace_status(
        self,
        trace_id: str,
        *,
        status: str,
        approval_status: str,
    ) -> TraceRecord | None:
        async with self._database.session() as session:
            trace = await session.get(Trace, trace_id)
            if trace is None:
                return None
            trace.status = status
            trace.approval_status = approval_status
            trace.updated_at = utcnow()
            await session.flush()
            return self._trace_record(trace)

    async def get_trace(self, trace_id: str) -> TraceRecord | None:
        async with self._database.session() as session:
            trace = await session.get(Trace, trace_id)
            return self._trace_record(trace) if trace is not None else None

    async def list_traces(self, limit: int = 50) -> list[TraceRecord]:
        async with self._database.session() as session:
            rows = (
                await session.execute(select(Trace).order_by(desc(Trace.created_at)).limit(limit))
            ).scalars()
            return [self._trace_record(row) for row in rows]

    async def get_trace_events(self, trace_id: str) -> list[dict[str, Any]]:
        async with self._database.session() as session:
            rows = (
                await session.execute(
                    select(TraceEvent)
                    .where(TraceEvent.trace_id == trace_id)
                    .order_by(TraceEvent.id)
                )
            ).scalars()
            return [dict(row.event) for row in rows]

    # ------------------------------------------------------------------
    # Workspace snapshots (frontend resume/history)
    # ------------------------------------------------------------------
    async def upsert_session(
        self,
        session_id: str,
        *,
        title: str,
        company: str,
        role: str,
        trace_id: str | None,
        snapshot: dict[str, Any],
    ) -> SessionRecord:
        async with self._database.session() as session:
            record = await session.get(WorkspaceSession, session_id)
            if record is None:
                record = WorkspaceSession(
                    id=session_id,
                    title=title,
                    company=company,
                    role=role,
                    trace_id=trace_id,
                    snapshot=snapshot,
                )
                session.add(record)
            else:
                record.title = title
                record.company = company
                record.role = role
                record.trace_id = trace_id
                record.snapshot = snapshot
                record.updated_at = utcnow()
            await session.flush()
            return self._session_record(record)

    async def get_session(self, session_id: str) -> SessionRecord | None:
        async with self._database.session() as session:
            record = await session.get(WorkspaceSession, session_id)
            return self._session_record(record) if record is not None else None

    async def list_sessions(self, limit: int = 100) -> list[SessionRecord]:
        async with self._database.session() as session:
            rows = (
                await session.execute(
                    select(WorkspaceSession)
                    .order_by(desc(WorkspaceSession.updated_at))
                    .limit(limit)
                )
            ).scalars()
            return [self._session_record(row) for row in rows]

    async def delete_session(self, session_id: str) -> bool:
        async with self._database.session() as session:
            record = await session.get(WorkspaceSession, session_id)
            if record is None:
                return False
            await session.delete(record)
            return True

    # ------------------------------------------------------------------
    # Artifacts
    # ------------------------------------------------------------------
    async def record_artifact(
        self,
        *,
        trace_id: str | None,
        backend: str,
        object_key: str,
        content_type: str,
        content: bytes,
    ) -> ArtifactRecord:
        record = Artifact(
            id=uuid.uuid4().hex,
            trace_id=trace_id,
            backend=backend,
            object_key=object_key,
            content_type=content_type,
            size=len(content),
            sha256=hashlib.sha256(content).hexdigest(),
        )
        async with self._database.session() as session:
            session.add(record)
            await session.flush()
            return ArtifactRecord(
                id=record.id,
                trace_id=record.trace_id,
                backend=record.backend,
                object_key=record.object_key,
                content_type=record.content_type,
                size=record.size,
                sha256=record.sha256,
            )

    async def get_artifact(self, artifact_id: str) -> ArtifactRecord | None:
        async with self._database.session() as session:
            record = await session.get(Artifact, artifact_id)
            if record is None:
                return None
            return ArtifactRecord(
                id=record.id,
                trace_id=record.trace_id,
                backend=record.backend,
                object_key=record.object_key,
                content_type=record.content_type,
                size=record.size,
                sha256=record.sha256,
            )

    async def delete_trace(self, trace_id: str) -> bool:
        async with self._database.session() as session:
            result = await session.execute(delete(Trace).where(Trace.trace_id == trace_id))
            return bool(cast(CursorResult[Any], result).rowcount)

    @staticmethod
    def _trace_record(trace: Trace) -> TraceRecord:
        return TraceRecord(
            trace_id=trace.trace_id,
            job_source=trace.job_source,
            status=trace.status,
            approval_status=trace.approval_status,
            created_at=trace.created_at,
            updated_at=trace.updated_at,
        )

    @staticmethod
    def _session_record(record: WorkspaceSession) -> SessionRecord:
        return SessionRecord(
            id=record.id,
            title=record.title,
            company=record.company,
            role=record.role,
            trace_id=record.trace_id,
            snapshot=dict(record.snapshot),
            created_at=record.created_at,
            updated_at=record.updated_at,
        )
