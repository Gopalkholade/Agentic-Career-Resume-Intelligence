from __future__ import annotations

from agent.nodes.tailored_resume_cover_letter_generator import generate_tailored
from agent.schemas import CandidateFact, JobRequirements, MatchResult
from eval.metrics import hallucination_rate

FACTS = [
    CandidateFact(
        fact_id="r:skill",
        source="resume",
        kind="skill",
        text="Python, FastAPI, Docker",
        verified=True,
    ),
    CandidateFact(
        fact_id="r:emp",
        source="resume",
        kind="employer",
        text="Built Python APIs at Acme",
        verified=True,
    ),
    CandidateFact(
        fact_id="r:sum",
        source="resume",
        kind="summary",
        text="Jane Doe builds Python services.",
        verified=True,
    ),
]


def test_no_hallucinated_facts() -> None:
    req = JobRequirements(
        title="Python Engineer",
        company="Acme",
        required_skills=["Python", "Kubernetes"],
        keywords=[],
    )
    match = MatchResult(matched_skills=["Python"], missing_skills=["Kubernetes"], match_score=0.5)
    gen = generate_tailored(req, match, FACTS)
    output = gen.resume_markdown + "\n" + gen.cover_letter_markdown

    # no invented employers/skills
    for forbidden in [
        "Google",
        "Microsoft",
        "Kubernetes expert",
        "10 years",
        "PhD",
        "Senior at FakeCo",
    ]:
        assert forbidden not in output, forbidden

    # claimed-not-verified facts are not used
    claimed = [
        *FACTS,
        CandidateFact(
            fact_id="c",
            source="resume",
            kind="skill",
            text="Kubernetes expert",
            verified=False,
            claimed=True,
        ),
    ]
    gen2 = generate_tailored(req, match, claimed)
    assert "Kubernetes expert" not in gen2.resume_markdown + gen2.cover_letter_markdown

    # hallucination rate on emitted skills = 0 (all supported)
    supported = [f.text for f in FACTS]
    emitted_skills = [
        b
        for sec in gen.resume_json
        if sec.heading == "Skills"
        for b in sec.bullets
        if b in {"Python", "FastAPI", "Docker"}
    ]
    assert hallucination_rate(emitted_skills, supported) == 0.0
    # missing skill flagged, not claimed
    assert "Kubernetes" in gen.ungrounded_flags
