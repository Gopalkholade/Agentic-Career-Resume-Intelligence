from __future__ import annotations

from agent.nodes.skill_gap_semantic_matcher import match_requirements
from agent.schemas import CandidateFact, JobRequirements


def _facts() -> list[CandidateFact]:
    return [
        CandidateFact(
            fact_id="r:skill",
            source="resume",
            kind="skill",
            text="Python, FastAPI, Docker, SQL",
            verified=True,
        ),
        CandidateFact(
            fact_id="g:repo",
            source="github",
            kind="project",
            text="LangGraph RAG service with Langfuse",
            verified=True,
        ),
    ]


def test_match_requires_evidence_no_fabrication() -> None:
    req = JobRequirements(
        title="Engineer",
        required_skills=["Python", "FastAPI", "Kubernetes"],
        preferred_skills=["LangGraph"],
        keywords=[],
    )
    m = match_requirements(req, _facts())
    assert "Python" in m.matched_skills
    assert "FastAPI" in m.matched_skills
    assert "Kubernetes" in m.missing_skills  # not invented
    assert 0.0 <= m.match_score <= 1.0
    assert m.evidence  # hybrid retrieval produced evidence
    fact_ids = {f.fact_id for f in _facts()}
    assert all(e.fact_id in fact_ids for e in m.evidence)


def test_hybrid_emits_matched_missing_partial_score() -> None:
    req = JobRequirements(title="x", required_skills=["Python"], keywords=[])
    m = match_requirements(req, _facts())
    assert m.matched_skills and not m.missing_skills
    assert m.match_score == 1.0


def test_unverified_facts_do_not_inflate_matches() -> None:
    facts = [
        CandidateFact(fact_id="v", source="resume", kind="skill", text="Python", verified=True),
        CandidateFact(
            fact_id="u",
            source="resume",
            kind="skill",
            text="Kubernetes",
            verified=False,
            claimed=True,
        ),
    ]
    req = JobRequirements(title="Engineer", required_skills=["Python", "Kubernetes"])
    m = match_requirements(req, facts)
    assert "Kubernetes" in m.missing_skills
    assert "Kubernetes" not in m.matched_skills
    assert all(e.fact_id != "u" for e in m.evidence)


def test_claimed_facts_are_used_when_no_verified_facts_exist() -> None:
    facts = [
        CandidateFact(
            fact_id="c",
            source="resume",
            kind="skill",
            text="Kubernetes",
            verified=False,
            claimed=True,
        )
    ]
    req = JobRequirements(title="Engineer", required_skills=["Kubernetes"])
    m = match_requirements(req, facts)
    assert "Kubernetes" in m.matched_skills
    assert m.match_score == 1.0
