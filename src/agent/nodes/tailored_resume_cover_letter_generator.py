from __future__ import annotations

import hashlib
import re
from typing import Any

from agent.config import Settings
from agent.rendering import (
    DEFAULT_FONT_ID,
    DEFAULT_FONT_SCALE,
    DEFAULT_TEMPLATE,
    render_resume_pdf,
)
from agent.schemas import (
    CandidateFact,
    Generation,
    JobRequirements,
    MatchResult,
    ResumeSection,
)
from agent.state import AgentState


def _fact_texts(facts: list[CandidateFact]) -> list[str]:
    return [f.text for f in facts]


def _fact_pairs(facts: list[CandidateFact], kind: str) -> list[tuple[str, str]]:
    return [(f.fact_id, f.text) for f in facts if f.kind == kind]


def _dedupe_pairs(pairs: list[tuple[str, str]]) -> list[tuple[str, str]]:
    seen: set[str] = set()
    out: list[tuple[str, str]] = []
    for fact_id, text in pairs:
        key = text.strip().lower()
        if key and key not in seen:
            seen.add(key)
            out.append((fact_id, text.strip()))
    return out


def _contains(text: str, needle: str) -> bool:
    return re.search(rf"(?<![A-Za-z0-9]){re.escape(needle)}(?![A-Za-z0-9])", text, re.I) is not None


_STRUCTURAL_LABELS = frozenset(
    {
        "summary",
        "profile",
        "objective",
        "skills",
        "experience",
        "work experience",
        "work history",
        "projects",
        "education",
        "certifications",
        "contact",
    }
)
_INLINE_LABEL = re.compile(
    r"^(?:summary|profile|objective|skills|experience|work experience|work history|"
    r"projects|education|certifications|contact)\s*:\s*",
    re.I,
)


def _clean_fact_text(text: str) -> str:
    """Turn a parsed multi-line fact blob into one readable line.

    Only formatting changes: bare section labels are dropped and lines without
    terminal punctuation get a full stop. No content words are added or reordered.
    """
    kept: list[str] = []
    for raw in text.splitlines():
        line = re.sub(r"\s+", " ", raw).strip()
        if not line or line.strip(":-•* ").casefold() in _STRUCTURAL_LABELS:
            continue
        line = _INLINE_LABEL.sub("", line).strip()
        if not line:
            continue
        kept.append(line if line.endswith((".", "!", "?")) else f"{line}.")
    return " ".join(kept)


def _dedupe_casefold(items: list[str]) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for item in items:
        key = item.strip().casefold()
        if key and key not in seen:
            seen.add(key)
            out.append(item.strip())
    return out


def _split_skill_fact(text: str) -> list[str]:
    """One skill fact often contains a comma-separated list; emit one skill per bullet."""
    return _dedupe_casefold([part for part in re.split(r"[,;]+", text) if part.strip()])


_FACT_TOKEN = re.compile(r"[A-Za-z][A-Za-z0-9+#/.\-]*|\d+(?:\.\d+)?%?")


def _fact_tokens(text: str) -> set[str]:
    """Proper nouns and numbers: the tokens that can smuggle a new claim into prose."""
    return {
        token.casefold()
        for token in _FACT_TOKEN.findall(text)
        if token[:1].isupper() or any(ch.isdigit() for ch in token)
    }


def _select_facts(facts: list[CandidateFact]) -> tuple[list[CandidateFact], list[str]]:
    """Prefer verified facts; fall back to claimed facts with an explicit flag."""
    verified = [f for f in facts if f.verified]
    if verified:
        return verified, []
    claimed = [f for f in facts if f.claimed]
    if claimed:
        return claimed, ["Only claimed (not independently verified) facts were available."]
    return [], []


def _supported_skills(facts: list[CandidateFact]) -> list[str]:
    """Skills literally present in verified facts. Never invents skills."""
    corpus = "\n".join(_fact_texts(facts))
    from agent.nodes.job_requirement_extractor import SKILL_KEYWORDS

    return [
        s
        for s in SKILL_KEYWORDS
        if re.search(rf"(?<![A-Za-z0-9]){re.escape(s)}(?![A-Za-z0-9])", corpus, re.I)
    ]


# Fact-free phrasings used by the optional style pass. Every variant is boilerplate:
# the only candidate-specific content is the title/suffix copied from the original.
_COVER_OPENERS: tuple[str, ...] = (
    "I am writing to apply for {title}.",
    "I am applying for {title}.",
    "Please consider my application for the {title} position.",
)
_VERIFIED_SKILL_PREFIXES: tuple[str, ...] = (
    "My verified experience includes: ",
    "Verified skills include: ",
    "My verified background covers: ",
)
_CLAIMED_SKILL_PREFIXES: tuple[str, ...] = (
    "My background includes: ",
    "My background covers: ",
    "My skills include: ",
)
_VERIFIED_PROJECT_PREFIXES: tuple[str, ...] = (
    "Relevant verified projects include: ",
    "Verified projects include: ",
    "My verified project work includes: ",
)
_CLAIMED_PROJECT_PREFIXES: tuple[str, ...] = (
    "Relevant projects include: ",
    "Projects include: ",
    "My project work includes: ",
)
_VERIFIED_CLOSINGS: tuple[str, ...] = (
    "I have not claimed any skill, employer, or achievement that is not supported by my verified profile.",
    "Every skill and employer named here is supported by my verified profile.",
    "Nothing in this letter goes beyond what my verified profile supports.",
)
_CLAIMED_CLOSINGS: tuple[str, ...] = (
    "This letter reflects candidate-supplied claims; those items have not been independently verified.",
    "The claims in this letter are candidate-supplied and not independently verified.",
    "Items named here are candidate-supplied claims pending independent verification.",
)
_STYLE_TEMPLATES: tuple[str, ...] = (
    *_COVER_OPENERS,
    *_VERIFIED_SKILL_PREFIXES,
    *_CLAIMED_SKILL_PREFIXES,
    *_VERIFIED_PROJECT_PREFIXES,
    *_CLAIMED_PROJECT_PREFIXES,
    *_VERIFIED_CLOSINGS,
    *_CLAIMED_CLOSINGS,
)


def generate_tailored(
    requirements: JobRequirements,
    match: MatchResult,
    facts: list[CandidateFact],
    *,
    style_pass: bool = False,
) -> Generation:
    selected, selection_flags = _select_facts(facts)

    supported_skills = _supported_skills(selected)
    supported_lower = {s.casefold() for s in supported_skills}
    # Only retain matched skills that are actually supported by selected facts.
    matched_supported = _dedupe_casefold(
        [s for s in match.matched_skills if s.casefold() in supported_lower]
    )

    summaries = _dedupe_pairs(_fact_pairs(selected, "summary"))
    employers = _dedupe_pairs(_fact_pairs(selected, "employer"))
    projects = _dedupe_pairs(_fact_pairs(selected, "project"))
    education = _dedupe_pairs(_fact_pairs(selected, "education"))
    certifications = _dedupe_pairs(_fact_pairs(selected, "certification"))
    skill_facts = _dedupe_pairs(_fact_pairs(selected, "skill"))
    target_skills = matched_supported or [
        s
        for s in (requirements.required_skills + requirements.preferred_skills)
        if s.casefold() in supported_lower
    ]
    if target_skills:
        skill_facts = [
            (fact_id, text)
            for fact_id, text in skill_facts
            if any(_contains(text, skill) for skill in target_skills)
        ]

    used_ids: set[str] = set()
    sections: list[ResumeSection] = []

    if summaries:
        fact_id, text = summaries[0]
        used_ids.add(fact_id)
        sections.append(ResumeSection(heading="Summary", bullets=[_clean_fact_text(text)[:600]]))

    if matched_supported or skill_facts:
        bullets: list[str] = []
        seen_skills: set[str] = set()
        for skill in matched_supported:
            key = skill.casefold()
            if key in seen_skills:
                continue
            seen_skills.add(key)
            bullets.append(skill)
            for fact in selected:
                if _contains(fact.text, skill):
                    used_ids.add(fact.fact_id)
        for fact_id, text in skill_facts:
            used_ids.add(fact_id)
            for skill in _split_skill_fact(text):
                key = skill.casefold()
                if key in seen_skills:
                    continue
                seen_skills.add(key)
                bullets.append(skill)
        sections.append(ResumeSection(heading="Skills", bullets=bullets[:30]))

    for heading, pairs, limit in (
        ("Experience", employers, 20),
        ("Projects", projects, 15),
        ("Education", education, 10),
        ("Certifications", certifications, 10),
    ):
        kept = pairs[:limit]
        if not kept:
            continue
        used_ids.update(fact_id for fact_id, _ in kept)
        sections.append(ResumeSection(heading=heading, bullets=[text for _, text in kept]))

    resume_md = _render_resume_markdown(sections)
    cover_md = _render_cover_letter(
        requirements,
        matched_supported,
        [_clean_fact_text(text)[:600] for _, text in summaries],
        [_clean_fact_text(text)[:300] for _, text in projects],
        using_claimed=bool(selection_flags),
    )

    # Flag anything requested but not grounded; do not claim it.
    ungrounded = [*selection_flags]
    ungrounded += [s for s in match.missing_skills]
    ungrounded += [f"not claimed; requirement only: {s}" for s in match.partial_skills]

    generation = Generation(
        resume_markdown=resume_md,
        cover_letter_markdown=cover_md,
        resume_json=sections,
        grounded_fact_ids=sorted(used_ids),
        ungrounded_flags=_dedupe(ungrounded),
    )
    return apply_cosmetic_pass(generation) if style_pass else generation


def _dedupe(items: list[str]) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for item in items:
        key = item.strip().lower()
        if key and key not in seen:
            seen.add(key)
            out.append(item.strip())
    return out


def _render_resume_markdown(sections: list[ResumeSection]) -> str:
    lines: list[str] = ["# Tailored Resume", ""]
    for sec in sections:
        lines.append(f"## {sec.heading}")
        lines.append("")
        for b in sec.bullets:
            lines.append(f"- {b}")
        lines.append("")
    return "\n".join(lines).strip() + "\n"


def _render_cover_letter(
    requirements: JobRequirements,
    matched_skills: list[str],
    summaries: list[str],
    projects: list[str],
    *,
    using_claimed: bool = False,
) -> str:
    company = requirements.company.strip()
    title = requirements.title.strip() or "the role"
    salutation = f"Dear {company} hiring team," if company else "Dear Hiring Team,"
    lines: list[str] = ["# Cover Letter", "", salutation, ""]
    lines.append(f"I am writing to apply for {title}.")
    if summaries:
        lines.append("")
        lines.append(summaries[0][:600])
    if matched_skills:
        lines.append("")
        prefix = (
            "My background includes: " if using_claimed else "My verified experience includes: "
        )
        lines.append(prefix + ", ".join(matched_skills[:12]) + ".")
    if projects:
        lines.append("")
        prefix = (
            "Relevant projects include: "
            if using_claimed
            else "Relevant verified projects include: "
        )
        lines.append(prefix + projects[0][:300])
    lines.append("")
    if using_claimed:
        lines.append(
            "This letter reflects candidate-supplied claims; those items have not been independently verified."
        )
    else:
        lines.append(
            "I have not claimed any skill, employer, or achievement that is not supported by my verified profile."
        )
    lines.append("")
    lines.append("Sincerely,")
    lines.append("Candidate")
    return "\n".join(lines).strip() + "\n"


def _pick(choices: tuple[str, ...], seed: bytes, offset: int) -> str:
    return choices[seed[offset % len(seed)] % len(choices)]


def _rewrite_cover_letter(cover: str, seed: bytes) -> str:
    """Swap boilerplate phrasings only; candidate-specific text is copied verbatim."""
    out: list[str] = []
    for line in cover.splitlines():
        if line.startswith("I am writing to apply for "):
            title = line[len("I am writing to apply for ") :].rstrip(".")
            out.append(_pick(_COVER_OPENERS, seed, 0).format(title=title))
        elif line.startswith("My verified experience includes: ") or line.startswith(
            "My background includes: "
        ):
            verified = line.startswith("My verified")
            choices = _VERIFIED_SKILL_PREFIXES if verified else _CLAIMED_SKILL_PREFIXES
            out.append(_pick(choices, seed, 1) + line.split(": ", 1)[1])
        elif line.startswith("Relevant verified projects include: ") or line.startswith(
            "Relevant projects include: "
        ):
            verified = line.startswith("Relevant verified")
            choices = _VERIFIED_PROJECT_PREFIXES if verified else _CLAIMED_PROJECT_PREFIXES
            out.append(_pick(choices, seed, 2) + line.split(": ", 1)[1])
        elif line.startswith("I have not claimed any skill") or line.startswith(
            "This letter reflects candidate-supplied claims"
        ):
            choices = _VERIFIED_CLOSINGS if line.startswith("I have not") else _CLAIMED_CLOSINGS
            out.append(_pick(choices, seed, 3))
        else:
            out.append(line)
    text = "\n".join(out)
    return text + ("\n" if cover.endswith("\n") else "")


def _is_fact_preserving(generation: Generation, proposed_cover: str) -> bool:
    """Reject rewrites that add a name/number or change cover-letter structure."""
    before = [ln for ln in generation.cover_letter_markdown.splitlines() if ln.strip()]
    after = [ln for ln in proposed_cover.splitlines() if ln.strip()]
    if not before or not after:
        return False
    if len(before) != len(after) or before[0] != after[0] or before[-1] != after[-1]:
        return False
    allowed = _fact_tokens(
        generation.resume_markdown
        + "\n"
        + generation.cover_letter_markdown
        + "\n"
        + " ".join(_STYLE_TEMPLATES)
    )
    return not (_fact_tokens(proposed_cover) - allowed)


def apply_cosmetic_pass(
    generation: Generation,
    *,
    proposed_cover_letter_markdown: str | None = None,
) -> Generation:
    """Optional style-only pass. Never changes facts, grounding, or resume bullets.

    With no proposed text, boilerplate phrasings are varied deterministically.
    Callers may supply their own rewrite; it is accepted only if it introduces no
    new proper noun/number and keeps the cover-letter structure intact. Otherwise
    the original generation is returned unchanged.
    """
    if proposed_cover_letter_markdown is None:
        seed = hashlib.sha256("\n".join(generation.grounded_fact_ids).encode("utf-8")).digest()
        proposed = _rewrite_cover_letter(generation.cover_letter_markdown, seed)
    else:
        proposed = proposed_cover_letter_markdown
    if not _is_fact_preserving(generation, proposed):
        return generation
    return generation.model_copy(update={"cover_letter_markdown": proposed})


def tailored_resume_cover_letter_generator(state: AgentState) -> dict[str, Any]:
    """LangGraph node. No final output is written; human approval happens next."""
    if state.requirements is None or state.match is None:
        return {
            "errors": [
                *state.errors,
                "TailoredResumeCoverLetterGenerator: requirements/match missing",
            ]
        }
    generation = generate_tailored(
        state.requirements,
        state.match,
        state.candidate_facts,
        style_pass=Settings.from_env().style_pass,
    )
    return {"generation": generation}


def render_pdf_bytes(
    markdown_text: str,
    *,
    font_id: str = DEFAULT_FONT_ID,
    template: str = DEFAULT_TEMPLATE,
    font_scale: float = DEFAULT_FONT_SCALE,
) -> bytes:
    """Render accepted Markdown to a typographic PDF. No facts are added or rewritten."""
    return render_resume_pdf(
        markdown_text,
        font_id=font_id,
        template=template,
        font_scale=font_scale,
    )
