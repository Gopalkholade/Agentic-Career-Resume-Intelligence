from __future__ import annotations

import pytest
from pydantic import ValidationError

from agent.nodes.job_requirement_extractor import (
    extract_job_requirements,
    job_requirements_from_json,
)
from agent.schemas import JobRequirements

JD = """Senior Python Engineer at Acme Corp
Company: Acme Corp
Required: Python, FastAPI, Docker, Kubernetes, SQL
Preferred: LangGraph, RAG, Langfuse
Responsibilities
- Build production ML services in Python
- Collaborate with data scientists
- Design and maintain APIs
5+ years experience
Bachelor in Computer Science
AWS Certified Solutions Architect
Domain: fintech
"""


def test_schema_validity_and_no_invented_fields() -> None:
    req = extract_job_requirements(JD)
    assert isinstance(req, JobRequirements)
    # extra='forbid'; no invented fields
    with pytest.raises(ValidationError):
        JobRequirements.model_validate({**req.model_dump(), "invented_field": 1})


def test_required_and_preferred_skills_partition() -> None:
    req = extract_job_requirements(JD)
    assert "Python" in req.required_skills
    assert "FastAPI" in req.required_skills
    assert "Kubernetes" in req.required_skills
    assert "LangGraph" in req.preferred_skills or "LangGraph" in req.required_skills
    # skills not present must not be invented
    assert "TensorFlow" not in req.required_skills + req.preferred_skills


def test_no_invented_skills() -> None:
    req = extract_job_requirements("We need someone to write docs.")
    assert req.required_skills == []
    assert req.preferred_skills == []


def test_years_seniority_education_certs() -> None:
    req = extract_job_requirements(JD)
    assert req.seniority == "senior"
    assert req.years_experience == 5
    assert any("Computer Science" in e for e in req.education)
    assert "AWS Certified" in req.certifications
    assert req.company == "Acme Corp"


def test_job_requirements_from_json_rejects_unknown_fields() -> None:
    with pytest.raises(ValidationError):
        job_requirements_from_json({"title": "x", "nope": 1})


def test_job_requirements_from_json_grounds_against_source() -> None:
    req = job_requirements_from_json(
        {
            "title": "Engineer",
            "required_skills": ["Python", "Kubernetes"],
            "preferred_skills": ["RAG"],
            "certifications": ["AWS Certified"],
        },
        source_text="We use Python and RAG.",
    )
    assert req.required_skills == ["Python"]
    assert req.preferred_skills == ["RAG"]
    assert req.certifications == []


def test_node_is_pure() -> None:
    from agent.nodes.job_requirement_extractor import job_requirement_extractor
    from agent.state import AgentState

    state = AgentState(job_description=JD, candidate_facts=[])
    out = job_requirement_extractor(state)
    assert isinstance(out["requirements"], JobRequirements)
    assert state.requirements is None  # input not mutated
