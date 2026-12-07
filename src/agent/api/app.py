from __future__ import annotations

import json
import logging
import os
import re
import secrets
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

import httpx
from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request, Response
from fastapi.responses import JSONResponse
from langchain_core.runnables import RunnableConfig
from langgraph.types import Command
from pydantic import BaseModel, Field, field_validator

try:
    from dotenv import load_dotenv

    load_dotenv()
except ImportError:  # pragma: no cover - optional convenience only
    pass

from agent.ingestion.job_sources import fetch_job, normalize_text_job
from agent.ingestion.text import ExtractionError
from agent.llm.tracing import make_tracer
from agent.nodes.tailored_resume_cover_letter_generator import render_pdf_bytes
from agent.profile.facts import facts_from_resume_text
from agent.rendering import (
    DEFAULT_FONT_ID,
    DEFAULT_FONT_SCALE,
    DEFAULT_TEMPLATE,
    FONT_IDS,
    MAX_FONT_SCALE,
    MIN_FONT_SCALE,
    TEMPLATES,
    resolve_font_id,
)
from agent.runtime import close_runtime, get_runtime
from agent.schemas import ApprovalDecision, CandidateFact


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    await get_runtime()
    try:
        yield
    finally:
        await close_runtime()


app = FastAPI(
    title="Agentic Career & Resume Intelligence",
    version="0.1.0",
    lifespan=lifespan,
)

_tracer = make_tracer()
_logger = logging.getLogger("agent.api")
_TRACE_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,128}$")
_SESSION_ID_RE = _TRACE_ID_RE
_MAX_SNAPSHOT_BYTES = 256_000


@app.exception_handler(Exception)
async def _unexpected_error(_request: Request, exc: Exception) -> JSONResponse:
    """Never return internal exception text or tracebacks to API clients."""
    _logger.exception("Unhandled API error: %s", type(exc).__name__, exc_info=exc)
    return JSONResponse(status_code=500, content={"detail": "Internal server error"})


class AnalyzeRequest(BaseModel):
    job_description: str | None = Field(default=None, max_length=200_000)
    job_url: str | None = Field(default=None, max_length=2_000)
    resume_text: str | None = Field(default=None, max_length=200_000)
    candidate_facts: list[CandidateFact] = Field(default_factory=list, max_length=1_000)
    hints: list[str] = Field(default_factory=list, max_length=20)
    trace_id: str | None = Field(
        default=None,
        max_length=128,
        description="Deprecated; the server always issues the trace id.",
    )

    @field_validator("hints")
    @classmethod
    def _bound_hints(cls, values: list[str]) -> list[str]:
        cleaned = [value.strip() for value in values if value.strip()]
        if any(len(value) > 500 for value in cleaned):
            raise ValueError("each hint must be at most 500 characters")
        return cleaned


class AnalyzeResponse(BaseModel):
    trace_id: str
    approval_status: str
    interrupted: bool
    requirements: dict[str, Any] | None = None
    match: dict[str, Any] | None = None
    generation: dict[str, Any] | None = None
    errors: list[str] = Field(default_factory=list)


class ApproveRequest(BaseModel):
    trace_id: str = Field(max_length=128)
    approved: bool
    edits: str | None = Field(default=None, max_length=200_000)
    reviewer: str | None = Field(default=None, max_length=255)


class SessionSnapshotRequest(BaseModel):
    title: str = Field(default="", max_length=255)
    company: str = Field(default="", max_length=255)
    role: str = Field(default="", max_length=255)
    trace_id: str | None = Field(default=None, max_length=128)
    snapshot: dict[str, Any]

    @field_validator("snapshot")
    @classmethod
    def _bound_snapshot(cls, value: dict[str, Any]) -> dict[str, Any]:
        try:
            encoded = json.dumps(value, ensure_ascii=False, default=str)
        except (TypeError, ValueError) as exc:
            raise ValueError("snapshot must be JSON-serializable") from exc
        if len(encoded.encode("utf-8")) > _MAX_SNAPSHOT_BYTES:
            raise ValueError(f"snapshot exceeds {_MAX_SNAPSHOT_BYTES} bytes")
        return value


def _require_api_key(x_api_key: str | None = Header(default=None)) -> None:
    """Optional shared-secret auth. Disabled when APP_API_KEY is unset."""
    expected = os.environ.get("APP_API_KEY")
    if expected and not secrets.compare_digest(x_api_key or "", expected):
        raise HTTPException(status_code=401, detail="Invalid or missing API key")


def _check_trace_id(trace_id: str) -> str:
    """Reject malformed ids before they reach checkpoints or response headers."""
    if not _TRACE_ID_RE.fullmatch(trace_id):
        raise HTTPException(status_code=422, detail="Invalid trace_id")
    return trace_id


def _check_session_id(session_id: str) -> str:
    if not _SESSION_ID_RE.fullmatch(session_id):
        raise HTTPException(status_code=422, detail="Invalid session_id")
    return session_id


def _response_from_result(trace_id: str, result: dict[str, Any]) -> AnalyzeResponse:
    reqs = result.get("requirements")
    match = result.get("match")
    gen = result.get("generation")
    return AnalyzeResponse(
        trace_id=trace_id,
        approval_status=str(result.get("approval_status", "pending")),
        interrupted=False,
        requirements=getattr(reqs, "model_dump", lambda: reqs)() if reqs is not None else None,
        match=getattr(match, "model_dump", lambda: match)() if match is not None else None,
        generation=getattr(gen, "model_dump", lambda: gen)() if gen is not None else None,
        errors=list(result.get("errors", [])),
    )


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/analyze", response_model=AnalyzeResponse, dependencies=[Depends(_require_api_key)])
async def analyze(req: AnalyzeRequest) -> AnalyzeResponse:
    # Always issue a server-side trace id; never let a client choose/overwrite a thread id.
    trace_id = uuid.uuid4().hex
    try:
        if req.job_url:
            posting = await fetch_job(req.job_url)
            job_text = posting.text
            job_source = req.job_url
        elif req.job_description:
            job_text = normalize_text_job(req.job_description).text
            job_source = "text"
        else:
            raise HTTPException(status_code=422, detail="Provide job_description or job_url")
    except ExtractionError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except httpx.HTTPError as exc:
        _logger.warning("Job URL fetch failed: %s", type(exc).__name__)
        raise HTTPException(status_code=502, detail="Failed to fetch job URL") from exc

    if req.hints:
        job_text = (
            f"{job_text}\n\n---\nCandidate tailoring hints (not job requirements):\n"
            + "\n".join(f"- {hint}" for hint in req.hints)
        )

    facts = list(req.candidate_facts)
    if req.resume_text:
        facts.extend(facts_from_resume_text(req.resume_text))

    runtime = await get_runtime()
    await runtime.repository.ensure_trace(trace_id, job_source)
    await runtime.repository.record_event(
        trace_id, {"event": "analyze_start", "job_source": job_source}
    )

    config: RunnableConfig = {"configurable": {"thread_id": trace_id}}
    initial: dict[str, Any] = {
        "job_description": job_text,
        "job_source": job_source,
        "candidate_facts": facts,
        "trace_id": trace_id,
    }
    try:
        result: dict[str, Any] = await runtime.graph.ainvoke(initial, config)
    except Exception as exc:
        await runtime.repository.record_event(
            trace_id, {"event": "analyze_error", "error": type(exc).__name__}
        )
        await runtime.repository.update_trace_status(
            trace_id, status="error", approval_status="error"
        )
        raise

    state = await runtime.graph.aget_state(config)
    interrupted = bool(state.tasks and any(t.interrupts for t in state.tasks))
    status = "pending" if interrupted else str(result.get("approval_status", "pending"))
    await runtime.repository.record_event(
        trace_id,
        {"event": "analyze_interrupted_pending_approval", "result_keys": sorted(result.keys())},
    )
    await runtime.repository.update_trace_status(trace_id, status=status, approval_status=status)
    return _response_from_result(trace_id, result).model_copy(update={"interrupted": interrupted})


@app.post("/approve", response_model=AnalyzeResponse, dependencies=[Depends(_require_api_key)])
async def approve(req: ApproveRequest) -> AnalyzeResponse:
    trace_id = _check_trace_id(req.trace_id)
    runtime = await get_runtime()
    config: RunnableConfig = {"configurable": {"thread_id": trace_id}}
    snapshot = await runtime.graph.aget_state(config)
    if snapshot.next == ():
        raise HTTPException(status_code=409, detail="No pending approval for this trace_id")
    decision = ApprovalDecision(approved=req.approved, edits=req.edits, reviewer=req.reviewer)
    await runtime.repository.record_event(
        trace_id, {"event": "approve", "decision": decision.model_dump()}
    )
    try:
        result: dict[str, Any] = await runtime.graph.ainvoke(
            Command(resume=decision.model_dump()), config
        )
    except Exception as exc:
        await runtime.repository.record_event(
            trace_id, {"event": "approve_error", "error": type(exc).__name__}
        )
        raise
    status = "approved" if req.approved else "rejected"
    await runtime.repository.record_event(trace_id, {"event": status})
    await runtime.repository.update_trace_status(trace_id, status=status, approval_status=status)
    return _response_from_result(trace_id, result)


@app.get("/finalize/{trace_id}", dependencies=[Depends(_require_api_key)])
async def finalize(
    trace_id: str,
    font: str = Query(default=DEFAULT_FONT_ID),
    template: str = Query(default=DEFAULT_TEMPLATE),
    scale: float = Query(default=DEFAULT_FONT_SCALE, ge=MIN_FONT_SCALE, le=MAX_FONT_SCALE),
) -> Response:
    """Return the final PDF only after explicit human approval.

    `font` and `template` are layout choices only: they never change the accepted
    content, so approval stays valid across re-renders.
    """
    trace_id = _check_trace_id(trace_id)
    font_id = resolve_font_id(font)
    if font_id is None:
        raise HTTPException(
            status_code=400,
            detail=f"Unknown font '{font}'. Expected one of: {', '.join(FONT_IDS)}",
        )
    template_id = template.strip().lower()
    if template_id not in TEMPLATES:
        raise HTTPException(
            status_code=400,
            detail=f"Unknown template '{template}'. Expected one of: {', '.join(TEMPLATES)}",
        )

    runtime = await get_runtime()
    config: RunnableConfig = {"configurable": {"thread_id": trace_id}}
    values = (await runtime.graph.aget_state(config)).values or {}
    if values.get("approval_status") != "approved":
        raise HTTPException(status_code=409, detail="Generation is not approved")
    generation = values.get("generation")
    if generation is None:
        raise HTTPException(status_code=404, detail="No generation for this trace_id")
    pdf = render_pdf_bytes(
        generation.resume_markdown + "\n\n" + generation.cover_letter_markdown,
        font_id=font_id,
        template=template_id,
        font_scale=scale,
    )
    object_key = f"traces/{trace_id}/resume-{uuid.uuid4().hex}.pdf"
    stored_key = await runtime.artifact_store.put(object_key, pdf, "application/pdf")
    artifact = await runtime.repository.record_artifact(
        trace_id=trace_id,
        backend=runtime.artifact_store.backend_name,
        object_key=stored_key,
        content_type="application/pdf",
        content=pdf,
    )
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="resume-{trace_id}.pdf"',
            "X-Artifact-Id": artifact.id,
        },
    )


@app.get("/trace/{trace_id}", dependencies=[Depends(_require_api_key)])
async def trace(trace_id: str) -> dict[str, Any]:
    trace_id = _check_trace_id(trace_id)
    runtime = await get_runtime()
    config: RunnableConfig = {"configurable": {"thread_id": trace_id}}
    snap = await runtime.graph.aget_state(config)
    record = await runtime.repository.get_trace(trace_id)
    events = await runtime.repository.get_trace_events(trace_id)
    state_values = snap.values or {}
    return {
        "trace_id": trace_id,
        "events": events,
        "next": list(snap.next),
        "approval_status": state_values.get("approval_status")
        or (record.approval_status if record is not None else None),
        "status": record.status if record is not None else None,
        "created_at": record.created_at.isoformat() if record is not None else None,
        "updated_at": record.updated_at.isoformat() if record is not None else None,
        "langfuse_configured": _tracer.__class__.__name__ != "_NoOpTracer",
    }


@app.get("/sessions", dependencies=[Depends(_require_api_key)])
async def list_sessions(limit: int = Query(default=100, ge=1, le=500)) -> list[dict[str, Any]]:
    runtime = await get_runtime()
    records = await runtime.repository.list_sessions(limit=limit)
    return [_session_payload(record) for record in records]


@app.get("/sessions/{session_id}", dependencies=[Depends(_require_api_key)])
async def get_session(session_id: str) -> dict[str, Any]:
    session_id = _check_session_id(session_id)
    runtime = await get_runtime()
    record = await runtime.repository.get_session(session_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Session not found")
    return _session_payload(record)


@app.put("/sessions/{session_id}", dependencies=[Depends(_require_api_key)])
async def put_session(session_id: str, req: SessionSnapshotRequest) -> dict[str, Any]:
    session_id = _check_session_id(session_id)
    trace_id = _check_trace_id(req.trace_id) if req.trace_id else None
    runtime = await get_runtime()
    record = await runtime.repository.upsert_session(
        session_id,
        title=req.title,
        company=req.company,
        role=req.role,
        trace_id=trace_id,
        snapshot=req.snapshot,
    )
    return _session_payload(record)


@app.delete("/sessions/{session_id}", dependencies=[Depends(_require_api_key)])
async def delete_session(session_id: str) -> dict[str, bool]:
    session_id = _check_session_id(session_id)
    runtime = await get_runtime()
    return {"deleted": await runtime.repository.delete_session(session_id)}


@app.get("/artifacts/{artifact_id}", dependencies=[Depends(_require_api_key)])
async def get_artifact(artifact_id: str) -> Response:
    artifact_id = _check_trace_id(artifact_id)
    runtime = await get_runtime()
    record = await runtime.repository.get_artifact(artifact_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Artifact not found")
    content = await runtime.artifact_store.get(record.object_key)
    return Response(
        content=content,
        media_type=record.content_type,
        headers={
            "Content-Disposition": (
                f'attachment; filename="resume-{artifact_id}.pdf"; '
                f"filename*=UTF-8''resume-{artifact_id}.pdf"
            ),
            "X-Artifact-Sha256": record.sha256,
        },
    )


def _session_payload(record: Any) -> dict[str, Any]:
    return {
        "id": record.id,
        "title": record.title,
        "company": record.company,
        "role": record.role,
        "trace_id": record.trace_id,
        "snapshot": record.snapshot,
        "created_at": record.created_at.isoformat(),
        "updated_at": record.updated_at.isoformat(),
    }


def main() -> None:
    import uvicorn

    host = os.environ.get("APP_HOST", "0.0.0.0")
    port = int(os.environ.get("APP_PORT", "8000"))
    uvicorn.run(app, host=host, port=port)


if __name__ == "__main__":
    main()
