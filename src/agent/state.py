from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from agent.schemas import ApprovalDecision, CandidateFact, Generation, JobRequirements, MatchResult

ApprovalStatus = Literal["pending", "approved", "rejected"]


class AgentState(BaseModel):
    """Typed LangGraph state. Pure node inputs/outputs; no hidden side effects."""

    model_config = ConfigDict(extra="forbid", arbitrary_types_allowed=True)

    job_description: str = ""
    job_source: str | None = None
    candidate_facts: list[CandidateFact] = Field(default_factory=list)
    requirements: JobRequirements | None = None
    match: MatchResult | None = None
    generation: Generation | None = None
    approval: ApprovalDecision | None = None
    approval_status: ApprovalStatus = "pending"
    trace_id: str | None = None
    errors: list[str] = Field(default_factory=list)
