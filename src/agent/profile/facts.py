from __future__ import annotations

import re
from typing import Any

from agent.ingestion.text import clean_text
from agent.schemas import CandidateFact

_SECTION_HEADINGS = re.compile(
    r"^(skills|technical skills|experience|work experience|employment|education|"
    r"certifications|projects|summary|profile|languages|publications)\b",
    re.IGNORECASE,
)


def facts_from_resume_text(resume_text: str, *, source: str = "resume") -> list[CandidateFact]:
    """Build CandidateFact[] from resume text. Only extracts what is present; no invented facts.

    Resume content is present-and-claimed: `verified` means the text is present in the
    supplied resume; `claimed` means it is candidate-asserted, not independently verified.
    """
    text = clean_text(resume_text)
    facts: list[CandidateFact] = []
    if not text:
        return facts

    facts.append(
        CandidateFact(
            fact_id=f"{source}:summary",
            source=source,
            kind="summary",
            text=text[:2000],
            verified=True,
            claimed=True,
        )
    )

    current_section = "summary"
    buf: list[str] = []
    idx = 0

    def flush(section: str, lines: list[str]) -> None:
        nonlocal idx
        body = clean_text("\n".join(lines))
        if not body:
            return
        kind = {
            "skills": "skill",
            "technical skills": "skill",
            "experience": "employer",
            "work experience": "employer",
            "employment": "employer",
            "education": "education",
            "certifications": "certification",
            "projects": "project",
            "languages": "skill",
            "publications": "publication",
        }.get(section.lower(), "summary")
        idx += 1
        facts.append(
            CandidateFact(
                fact_id=f"{source}:{kind}:{idx}",
                source=source,
                kind=kind,
                text=body,
                verified=True,
                claimed=True,
            )
        )

    for line in text.split("\n"):
        stripped = line.strip()
        heading_match = _SECTION_HEADINGS.match(stripped)
        if heading_match and len(stripped) <= 80:
            # Support inline headings like "Skills: Python, FastAPI".
            rest = stripped[heading_match.end() :].lstrip(": \t-").strip()
            flush(current_section, buf)
            buf = []
            current_section = heading_match.group(1)
            if rest:
                buf.append(rest)
            continue
        buf.append(stripped)
    flush(current_section, buf)
    return facts


def facts_from_github_repos(
    data: list[dict[str, Any]], *, source: str = "github"
) -> list[CandidateFact]:
    """Build CandidateFact[] from GitHub repo JSON. verified vs claimed flags honest.

    Public repo metadata is verified; claims inside READMEs are claimed-not-independently-verified.
    """
    facts: list[CandidateFact] = []
    for repo in data:
        name = str(repo.get("name") or repo.get("full_name") or "").strip()
        if not name:
            continue
        desc = str(repo.get("description") or "").strip()
        url = repo.get("html_url") or repo.get("url")
        lang = repo.get("language")
        topics = repo.get("topics") or []
        pieces = [name]
        if desc:
            pieces.append(desc)
        if lang:
            pieces.append(f"language={lang}")
        if topics:
            pieces.append("topics=" + ",".join(map(str, topics)))
        facts.append(
            CandidateFact(
                fact_id=f"github:repo:{name}",
                source=source,
                kind="project",
                text=" | ".join(pieces),
                url=str(url) if url else None,
                verified=True,
                claimed=False,
            )
        )
    return facts
