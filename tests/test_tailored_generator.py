from __future__ import annotations

import pytest

from agent.config import Settings
from agent.nodes.tailored_resume_cover_letter_generator import (
    apply_cosmetic_pass,
    generate_tailored,
    render_pdf_bytes,
)
from agent.rendering import FONT_IDS, TEMPLATES
from agent.schemas import CandidateFact, JobRequirements, MatchResult


def _facts() -> list[CandidateFact]:
    return [
        CandidateFact(
            fact_id="r:summary",
            source="resume",
            kind="summary",
            text="Jane Doe builds Python services.",
            verified=True,
        ),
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
            fact_id="r:claim",
            source="resume",
            kind="skill",
            text="Kubernetes expert",
            verified=False,
            claimed=True,
        ),
    ]


def test_no_fabrication_and_grounding() -> None:
    req = JobRequirements(
        title="Python Engineer",
        company="Acme",
        required_skills=["Python", "Kubernetes"],
        keywords=[],
    )
    match = MatchResult(matched_skills=["Python"], missing_skills=["Kubernetes"], match_score=0.5)
    gen = generate_tailored(req, match, _facts())
    out = gen.resume_markdown + gen.cover_letter_markdown
    # no invented employer
    assert "Google" not in out and "Microsoft" not in out
    # missing skill is flagged, not claimed
    assert "Kubernetes" in gen.ungrounded_flags
    assert "Kubernetes expert" not in out  # claimed-not-verified not used
    # grounded ids reference real facts
    assert set(gen.grounded_fact_ids) <= {f.fact_id for f in _facts() if f.verified}
    # structured JSON render
    assert gen.resume_json


def test_grounded_ids_only_include_used_facts() -> None:
    facts = [
        CandidateFact(
            fact_id="r:python", source="resume", kind="skill", text="Python", verified=True
        ),
        CandidateFact(
            fact_id="r:cobol", source="resume", kind="skill", text="COBOL", verified=True
        ),
    ]
    req = JobRequirements(title="Engineer", required_skills=["Python"])
    match = MatchResult(matched_skills=["Python"], match_score=1.0)
    gen = generate_tailored(req, match, facts)
    assert "COBOL" not in gen.resume_markdown
    assert gen.grounded_fact_ids == ["r:python"]


def test_only_claimed_facts_are_used_with_flag() -> None:
    facts = [
        CandidateFact(
            fact_id="c:python",
            source="resume",
            kind="skill",
            text="Python",
            verified=False,
            claimed=True,
        )
    ]
    req = JobRequirements(title="Engineer", required_skills=["Python"])
    match = MatchResult(matched_skills=["Python"], match_score=1.0)
    gen = generate_tailored(req, match, facts)
    assert "Python" in gen.resume_markdown
    assert any("claimed" in flag for flag in gen.ungrounded_flags)


def test_missing_company_uses_plain_salutation() -> None:
    gen = generate_tailored(JobRequirements(title="Engineer"), MatchResult(), _facts())
    assert "Dear Hiring Team," in gen.cover_letter_markdown
    assert "your team hiring team" not in gen.cover_letter_markdown


def test_summary_blob_is_rendered_on_one_line() -> None:
    facts = [
        CandidateFact(
            fact_id="r:blob",
            source="resume",
            kind="summary",
            text="Jane\nSkills\nPython, FastAPI, Docker\nExperience\nAcme",
            verified=True,
        )
    ]
    gen = generate_tailored(JobRequirements(title="Engineer"), MatchResult(), facts)
    summary = next(sec for sec in gen.resume_json if sec.heading == "Summary").bullets[0]
    assert "\n" not in summary
    assert "Skills" not in summary and "Experience" not in summary
    assert "Jane." in summary and "Acme." in summary


def test_inline_section_labels_are_stripped_from_summary() -> None:
    facts = [
        CandidateFact(
            fact_id="r:blob",
            source="resume",
            kind="summary",
            text="Jane Doe\nSkills: Python, FastAPI\nExperience: Built APIs at Acme",
            verified=True,
        )
    ]
    gen = generate_tailored(JobRequirements(title="Engineer"), MatchResult(), facts)
    summary = next(sec for sec in gen.resume_json if sec.heading == "Summary").bullets[0]
    assert "Skills:" not in summary and "Experience:" not in summary
    assert "Python, FastAPI." in summary


def test_skill_fact_is_split_and_deduped() -> None:
    gen = generate_tailored(
        JobRequirements(title="Python Engineer", required_skills=["Python", "FastAPI"]),
        MatchResult(matched_skills=["Python", "FastAPI", "Python"]),
        _facts(),
    )
    skills = next(sec for sec in gen.resume_json if sec.heading == "Skills").bullets
    assert skills.count("Python") == 1
    assert "FastAPI" in skills and "Docker" in skills
    assert "Python, FastAPI, Docker" not in skills


def test_style_pass_preserves_facts_and_grounding() -> None:
    req = JobRequirements(title="Python Engineer", company="Acme", required_skills=["Python"])
    base = generate_tailored(req, MatchResult(matched_skills=["Python"]), _facts())
    styled = apply_cosmetic_pass(base)
    assert styled.resume_markdown == base.resume_markdown
    assert styled.resume_json == base.resume_json
    assert styled.grounded_fact_ids == base.grounded_fact_ids
    assert styled.ungrounded_flags == base.ungrounded_flags
    assert "Python" in styled.cover_letter_markdown
    assert "Dear Acme hiring team," in styled.cover_letter_markdown


def test_style_pass_rejects_injected_fact() -> None:
    req = JobRequirements(title="Python Engineer", required_skills=["Python"])
    base = generate_tailored(req, MatchResult(matched_skills=["Python"]), _facts())
    injected = base.cover_letter_markdown.replace(
        "I am writing to apply for Python Engineer.",
        "I am writing to apply for Python Engineer with 10 years at Google.",
    )
    assert injected != base.cover_letter_markdown
    rejected = apply_cosmetic_pass(base, proposed_cover_letter_markdown=injected)
    assert rejected.cover_letter_markdown == base.cover_letter_markdown


def test_style_pass_accepts_fact_free_rewrite() -> None:
    req = JobRequirements(title="Python Engineer", required_skills=["Python"])
    base = generate_tailored(req, MatchResult(matched_skills=["Python"]), _facts())
    proposed = base.cover_letter_markdown.replace("I am writing to apply for", "I'm applying for")
    accepted = apply_cosmetic_pass(base, proposed_cover_letter_markdown=proposed)
    assert "I'm applying for Python Engineer." in accepted.cover_letter_markdown


def test_style_pass_env_flag(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ACRI_STYLE_PASS", "false")
    assert Settings.from_env().style_pass is False
    monkeypatch.setenv("ACRI_STYLE_PASS", "1")
    assert Settings.from_env().style_pass is True


def test_render_pdf_bytes() -> None:
    pdf = render_pdf_bytes("# Tailored Resume\n\n- Python\n")
    assert pdf.startswith(b"%PDF")


@pytest.mark.parametrize("font_id", FONT_IDS)
@pytest.mark.parametrize("template", TEMPLATES)
def test_render_pdf_bytes_font_matrix(font_id: str, template: str) -> None:
    markdown = (
        "# Tailored Resume\n\n## Skills\n\n- Python\n- FastAPI\n\n"
        "## Experience\n\nAcme Corp\n- Built things\n\n# Cover Letter\n\nDear team,\n\nHello.\n"
    )
    pdf = render_pdf_bytes(markdown, font_id=font_id, template=template, font_scale=10.5)
    assert pdf.startswith(b"%PDF")
    assert len(pdf) > 1000


def test_render_pdf_bytes_rejects_unknown_font() -> None:
    with pytest.raises(ValueError):
        render_pdf_bytes("# Tailored Resume", font_id="comic-sans")
