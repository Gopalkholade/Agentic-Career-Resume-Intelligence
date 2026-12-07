from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Seniority = Literal[
    "intern", "entry", "junior", "mid", "senior", "staff", "principal", "lead", "unknown"
]


class JobRequirements(BaseModel):
    """Structured job-description extraction. No invented fields; schema-validated."""

    model_config = ConfigDict(extra="forbid")

    title: str = Field(default="", description="Job title.")
    company: str = Field(default="", description="Hiring company/organization; empty if unknown.")
    required_skills: list[str] = Field(default_factory=list)
    preferred_skills: list[str] = Field(default_factory=list)
    responsibilities: list[str] = Field(default_factory=list)
    seniority: Seniority = "unknown"
    years_experience: int | None = Field(default=None, ge=0)
    education: list[str] = Field(default_factory=list)
    certifications: list[str] = Field(default_factory=list)
    keywords: list[str] = Field(default_factory=list)
    domain: str = Field(default="", description="Industry/domain; empty if unknown.")


class CandidateFact(BaseModel):
    """A single verifiable fact about the candidate. No fabrication."""

    model_config = ConfigDict(extra="forbid")

    fact_id: str
    source: str = Field(description="e.g. resume, github, profile, certificate.")
    kind: str = Field(
        description="e.g. skill, employer, project, education, certification, summary."
    )
    text: str
    url: str | None = None
    verified: bool = Field(
        default=False, description="True if directly evidenced; False if only claimed."
    )
    claimed: bool = Field(
        default=True, description="True if asserted by candidate but not independently verified."
    )


class Evidence(BaseModel):
    model_config = ConfigDict(extra="forbid")

    fact_id: str
    source: str
    snippet: str
    score: float


class MatchResult(BaseModel):
    model_config = ConfigDict(extra="forbid")

    matched_skills: list[str] = Field(default_factory=list)
    missing_skills: list[str] = Field(default_factory=list)
    partial_skills: list[str] = Field(default_factory=list)
    match_score: float = Field(default=0.0, ge=0.0, le=1.0)
    evidence: list[Evidence] = Field(default_factory=list)


class ResumeSection(BaseModel):
    model_config = ConfigDict(extra="forbid")

    heading: str
    bullets: list[str] = Field(default_factory=list)


class Generation(BaseModel):
    """Tailored output. Every claim must trace to facts/evidence."""

    model_config = ConfigDict(extra="forbid")

    resume_markdown: str
    cover_letter_markdown: str
    resume_json: list[ResumeSection] = Field(default_factory=list)
    grounded_fact_ids: list[str] = Field(default_factory=list)
    ungrounded_flags: list[str] = Field(
        default_factory=list, description="Claims omitted/flagged because unsupported."
    )


class ApprovalDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")

    approved: bool
    edits: str | None = Field(default=None, description="Optional edit-and-resume payload.")
    reviewer: str | None = None
