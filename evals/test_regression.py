from __future__ import annotations

from agent.nodes.job_requirement_extractor import extract_job_requirements

# Regression snapshot for a stable fixture. If this changes, inspect schema/no-invention rules.
JD = """Senior Python Engineer at Acme Corp
Company: Acme Corp
Required: Python, FastAPI, Docker, Kubernetes, SQL
Preferred: LangGraph, RAG, Langfuse
5+ years experience
Bachelor in Computer Science
AWS Certified Solutions Architect
"""


def test_regression_snapshot() -> None:
    req = extract_job_requirements(JD)
    assert req.title == "Senior Python Engineer at Acme Corp"
    assert req.company == "Acme Corp"
    assert req.seniority == "senior"
    assert req.years_experience == 5
    assert {"Python", "FastAPI", "Docker", "Kubernetes", "SQL"} <= set(req.required_skills)
    assert any("Computer Science" in e for e in req.education)
    assert "AWS Certified" in req.certifications
