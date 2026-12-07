from __future__ import annotations

import pytest
from pydantic import ValidationError

from agent.nodes.job_requirement_extractor import extract_job_requirements
from agent.schemas import CandidateFact, JobRequirements, MatchResult


def test_job_requirements_schema() -> None:
    req = extract_job_requirements("Python Engineer\nRequired: Python")
    JobRequirements.model_validate(req.model_dump())
    with pytest.raises(ValidationError):
        JobRequirements.model_validate({**req.model_dump(), "extra": "no"})


def test_match_schema_bounds() -> None:
    with pytest.raises(ValidationError):
        MatchResult(match_score=1.5)
    with pytest.raises(ValidationError):
        MatchResult(match_score=-0.1)


def test_candidate_fact_schema() -> None:
    with pytest.raises(ValidationError):
        CandidateFact(fact_id="x", source="resume", kind="skill", text="Python", invented=True)
