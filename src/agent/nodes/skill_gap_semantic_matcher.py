from __future__ import annotations

import re
from typing import Any

from agent.retrieval.hybrid import HybridRetriever
from agent.retrieval.vector_index import default_embedder, tokenize
from agent.schemas import CandidateFact, Evidence, JobRequirements, MatchResult
from agent.state import AgentState


def _present(text: str, needle: str) -> bool:
    return re.search(rf"(?<![A-Za-z0-9]){re.escape(needle)}(?![A-Za-z0-9])", text, re.I) is not None


def _corpus_text(facts: list[CandidateFact]) -> str:
    return "\n".join(f.text for f in facts)


def _matchable_facts(facts: list[CandidateFact]) -> list[CandidateFact]:
    """Prefer verified facts; use claimed facts only when nothing is verified."""
    verified = [f for f in facts if f.verified]
    return verified or [f for f in facts if f.claimed]


def _partial(skill: str, facts: list[CandidateFact]) -> bool:
    skill_tokens = {t for t in tokenize(skill) if len(t) > 1}
    if not skill_tokens:
        return False
    for fact in facts:
        fact_tokens = set(tokenize(fact.text))
        # partial: at least one substantive token overlaps, but full skill not present literally
        if skill_tokens & fact_tokens and not _present(fact.text, skill):
            return True
    return False


def match_requirements(
    requirements: JobRequirements,
    facts: list[CandidateFact],
    *,
    k_evidence: int = 5,
) -> MatchResult:
    """Hybrid dense+BM25 (RRF) matching. No fabricated matches; evidence required."""
    matchable = _matchable_facts(facts)
    retriever = HybridRetriever(matchable, embedder=default_embedder())
    corpus = _corpus_text(matchable)

    required = requirements.required_skills + requirements.preferred_skills
    # de-dupe preserving order
    seen: set[str] = set()
    skills: list[str] = []
    for s in required:
        key = s.lower()
        if key not in seen:
            seen.add(key)
            skills.append(s)

    matched: list[str] = []
    missing: list[str] = []
    partial: list[str] = []
    evidence: list[Evidence] = []

    for skill in skills:
        hits = retriever.retrieve(skill, k=3)
        literal = _present(corpus, skill)
        if literal:
            matched.append(skill)
        elif _partial(skill, matchable):
            partial.append(skill)
        else:
            missing.append(skill)
        evidence.extend(hits)

    # Also retrieve for keywords/responsibilities to gather evidence (not inflate match_score).
    for kw in requirements.keywords[:10]:
        evidence.extend(retriever.retrieve(kw, k=1))

    total = len(skills) or 1
    match_score = (len(matched) + 0.5 * len(partial)) / total
    match_score = max(0.0, min(1.0, match_score))

    # de-dupe evidence by fact_id keeping best score
    best: dict[str, Evidence] = {}
    for ev in evidence:
        cur = best.get(ev.fact_id)
        if cur is None or ev.score > cur.score:
            best[ev.fact_id] = ev
    ranked = sorted(best.values(), key=lambda e: e.score, reverse=True)[:k_evidence]

    return MatchResult(
        matched_skills=matched,
        missing_skills=missing,
        partial_skills=partial,
        match_score=match_score,
        evidence=ranked,
    )


def skill_gap_semantic_matcher(state: AgentState) -> dict[str, Any]:
    """LangGraph node. Requires requirements; matches against candidate facts."""
    if state.requirements is None:
        return {"errors": [*state.errors, "SkillGapSemanticMatcher: requirements missing"]}
    match = match_requirements(state.requirements, state.candidate_facts)
    return {"match": match}
