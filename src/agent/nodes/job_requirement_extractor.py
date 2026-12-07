from __future__ import annotations

import json
import re
from typing import Any

import httpx

from agent.ingestion.text import clean_text
from agent.schemas import JobRequirements, Seniority
from agent.state import AgentState

# Known skills are only emitted if the literal skill string appears in the JD. No invented skills.
SKILL_KEYWORDS: tuple[str, ...] = (
    "Python",
    "Java",
    "JavaScript",
    "TypeScript",
    "Go",
    "Rust",
    "C++",
    "C#",
    "Ruby",
    "PHP",
    "Scala",
    "Kotlin",
    "SQL",
    "PostgreSQL",
    "MySQL",
    "MongoDB",
    "Redis",
    "Snowflake",
    "BigQuery",
    "Databricks",
    "PyTorch",
    "TensorFlow",
    "scikit-learn",
    "sklearn",
    "pandas",
    "NumPy",
    "Spark",
    "Airflow",
    "dbt",
    "LangChain",
    "LangGraph",
    "Llama",
    "Qwen",
    "RAG",
    "FAISS",
    "Chroma",
    "pgvector",
    "BM25",
    "QLoRA",
    "LoRA",
    "PEFT",
    "transformers",
    "trl",
    "MLflow",
    "Langfuse",
    "FastAPI",
    "Flask",
    "Django",
    "React",
    "Vue",
    "Angular",
    "Node.js",
    "Docker",
    "Kubernetes",
    "AWS",
    "Azure",
    "GCP",
    "Google Cloud",
    "Terraform",
    "Ansible",
    "CI/CD",
    "GitHub Actions",
    "REST",
    "GraphQL",
    "gRPC",
    "Kafka",
    "RabbitMQ",
    "Celery",
    "Machine Learning",
    "Deep Learning",
    "NLP",
    "LLM",
    "GenAI",
    "MLOps",
    "LLMOps",
    "Data Engineering",
    "Git",
    "Linux",
    "Bash",
    "Shell",
    "Agile",
    "Scrum",
)

CERT_KEYWORDS: tuple[str, ...] = (
    "AWS Certified",
    "Azure Certified",
    "Google Cloud Certified",
    "PMP",
    "CISSP",
    "CKA",
    "CKAD",
    "Terraform Associate",
    "Scrum Master",
    "Certified Kubernetes",
    "CompTIA",
)

EDUCATION_KEYWORDS: tuple[str, ...] = (
    "Bachelor",
    "Master",
    "PhD",
    "Doctorate",
    "B.S.",
    "B.A.",
    "M.S.",
    "M.A.",
    "MBA",
    "BSc",
    "MSc",
    "Computer Science",
    "Software Engineering",
    "Data Science",
    "Electrical Engineering",
)

SENIORITY_MAP: list[tuple[re.Pattern[str], Seniority]] = [
    (re.compile(r"\bintern\b", re.I), "intern"),
    (re.compile(r"\b(principal)\b", re.I), "principal"),
    (re.compile(r"\b(staff)\b", re.I), "staff"),
    (re.compile(r"\b(lead|manager)\b", re.I), "lead"),
    (re.compile(r"\b(senior|sr\.)\b", re.I), "senior"),
    (re.compile(r"\b(junior|jr\.)\b", re.I), "junior"),
    (re.compile(r"\b(entry|associate|graduate)\b", re.I), "entry"),
    (re.compile(r"\b(mid|intermediate)\b", re.I), "mid"),
]

_YEARS = re.compile(r"(\d{1,2})\s*\+?\s*(?:years|yrs)\b", re.I)
_TITLE_LABEL = re.compile(r"^(?:job title|title|position|role)\s*:\s*", re.I)
_COMPANY_LABEL = re.compile(r"^(?:company|organization|employer|organisation)\s*:\s*", re.I)
_COMPANY_INLINE = re.compile(r"\b(?:at|@|join|for)\s+([A-Z][\w&.\- ]{1,60})", re.I)

PREFERRED_HEADINGS = re.compile(r"preferred|nice to have|bonus|good to have|plus", re.I)
REQUIRED_HEADINGS = re.compile(r"required|requirements|must have|qualifications|minimum", re.I)
RESP_HEADINGS = re.compile(
    r"responsibilities|what you(?:'|\u2019)?ll do|you will|key responsibilities", re.I
)


def _present(text: str, needle: str) -> bool:
    # Literal, case-insensitive match; token boundaries to avoid substring false positives.
    return re.search(rf"(?<![A-Za-z0-9]){re.escape(needle)}(?![A-Za-z0-9])", text, re.I) is not None


def _dedupe(items: list[str]) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for item in items:
        key = item.strip().lower()
        if key and key not in seen:
            seen.add(key)
            out.append(item.strip())
    return out


def _section_lines(text: str, heading_re: re.Pattern[str]) -> list[str]:
    lines = text.split("\n")
    out: list[str] = []
    active = False
    for line in lines:
        stripped = line.strip()
        if not stripped:
            continue
        m = heading_re.search(stripped)
        if m:
            rest = stripped[m.end() :].lstrip(": \t").strip()
            if rest:
                out.append(rest.lstrip("-*• ").strip())
            active = True
            continue
        is_heading = (
            len(stripped) <= 80
            and not stripped.startswith(("-", "*", "•"))
            and (stripped.endswith(":") or len(stripped.split()) <= 5)
        )
        if active and is_heading:
            break
        if active:
            out.append(stripped.lstrip("-*• ").strip())
    return out


def extract_job_requirements(job_description: str) -> JobRequirements:
    """Pure, deterministic, schema-valid extraction. Emits no invented fields/skills."""
    text = clean_text(job_description)
    lines = [ln.strip() for ln in text.split("\n") if ln.strip()]

    title = ""
    company = ""
    for _i, line in enumerate(lines[:8]):
        if _TITLE_LABEL.match(line):
            title = _TITLE_LABEL.sub("", line).strip()
        if _COMPANY_LABEL.match(line):
            company = _COMPANY_LABEL.sub("", line).strip()
    if not title and lines:
        first = lines[0]
        title = _TITLE_LABEL.sub("", first).strip()
        if len(title) > 120:
            title = title[:120].rstrip()
    if not company:
        m = _COMPANY_INLINE.search(text)
        if m:
            company = m.group(1).strip().rstrip(".")

    preferred_zone = "\n".join(_section_lines(text, PREFERRED_HEADINGS))
    required_zone = "\n".join(_section_lines(text, REQUIRED_HEADINGS))
    resp_zone = "\n".join(_section_lines(text, RESP_HEADINGS))

    required_skills: list[str] = []
    preferred_skills: list[str] = []
    for skill in SKILL_KEYWORDS:
        if _present(text, skill):
            if _present(preferred_zone, skill) and not _present(required_zone, skill):
                preferred_skills.append(skill)
            else:
                required_skills.append(skill)

    responsibilities = [ln.lstrip("-*• ").strip() for ln in resp_zone.split("\n") if ln.strip()]
    if not responsibilities:
        responsibilities = [
            ln.lstrip("-*• ").strip()
            for ln in lines
            if re.search(
                r"\b(you will|responsible for|responsibilities|build|design|develop|collaborate|maintain)\b",
                ln,
                re.I,
            )
            and len(ln) > 8
        ][:15]

    seniority: Seniority = "unknown"
    for pattern, level in SENIORITY_MAP:
        if pattern.search(text):
            seniority = level
            break

    years_experience: int | None = None
    ym = _YEARS.search(text)
    if ym:
        years_experience = int(ym.group(1))

    education = [kw for kw in EDUCATION_KEYWORDS if _present(text, kw)]
    certifications = [kw for kw in CERT_KEYWORDS if _present(text, kw)]
    keywords = _dedupe(required_skills + preferred_skills + certifications + education)

    domain = _infer_domain(text)

    req = JobRequirements(
        title=title,
        company=company,
        required_skills=_dedupe(required_skills),
        preferred_skills=_dedupe(preferred_skills),
        responsibilities=_dedupe(responsibilities),
        seniority=seniority,
        years_experience=years_experience,
        education=_dedupe(education),
        certifications=_dedupe(certifications),
        keywords=keywords,
        domain=domain,
    )
    # Strict re-validation; no invented fields.
    return JobRequirements.model_validate(req.model_dump())


def _infer_domain(text: str) -> str:
    domains = {
        "fintech": ["fintech", "bank", "payments", "trading"],
        "healthcare": ["healthcare", "medical", "clinical", "patient"],
        "e-commerce": ["e-commerce", "ecommerce", "retail", "marketplace"],
        "climate": ["climate", "energy", "sustainability"],
        "education": ["education", "edtech", "learning"],
        "security": ["security", "cybersecurity", "infosec"],
        "AI/ML": ["machine learning", "artificial intelligence", "genai", "llm"],
        "data": ["data platform", "analytics", "data engineering"],
    }
    low = text.lower()
    for name, keys in domains.items():
        if any(k in low for k in keys):
            return name
    return ""


def _grounded(items: list[str], text: str) -> list[str]:
    """Keep only items literally present in the source text."""
    return [item for item in items if _present(text, item)]


def job_requirements_from_json(
    payload: str | dict[str, Any], *, source_text: str | None = None
) -> JobRequirements:
    """Validate LLM/fine-tuned output against schema and optionally ground it in the JD."""
    data = json.loads(payload) if isinstance(payload, str) else payload
    req = JobRequirements.model_validate(data)
    if source_text is None:
        return req
    grounded = req.model_dump()
    for field in ("required_skills", "preferred_skills", "certifications", "education", "keywords"):
        grounded[field] = _grounded(grounded[field], source_text)
    return JobRequirements.model_validate(grounded)


def job_requirement_extractor(state: AgentState) -> dict[str, Any]:
    """LangGraph node. Pure function of input state. Deterministic offline baseline."""
    requirements = extract_job_requirements(state.job_description)
    return {"requirements": requirements}


JOB_EXTRACTOR_SYSTEM = (
    "You extract job requirements. Return ONLY valid JSON. No markdown. No prose. "
    "No invented fields. No invented skills/employers. Unknown -> empty string/list/null. "
    "Schema exactly: "
    "{title,company,required_skills[],preferred_skills[],responsibilities[],seniority,"
    "years_experience,education[],certifications[],keywords[],domain}. "
    "seniority one of intern|entry|junior|mid|senior|staff|principal|lead|unknown. "
    "required_skills vs preferred_skills: only skills literally present in the job description."
)


def _extract_json(raw: str) -> str:
    """Strip markdown fences/prose; return JSON substring. Caller validates."""
    s = raw.strip()
    if s.startswith("```"):
        # ```json ... ``` or ``` ... ```
        first = s.find("\n")
        s = s[first + 1 :] if first != -1 else s[3:]
        if s.rstrip().endswith("```"):
            s = s.rstrip()[:-3]
    s = s.strip()
    if s and s[0] != "{":
        start = s.find("{")
        end = s.rfind("}")
        if start != -1 and end != -1 and end > start:
            s = s[start : end + 1]
    return s


async def job_requirement_extractor_async(state: AgentState) -> dict[str, Any]:
    """Provider-backed LangGraph node. Optional LLM + schema validation + retry + deterministic fallback.

    - Uses any configured provider (see LLMClient). LLM_PROVIDER / JOB_EXTRACTOR_PROVIDER selects.
    - Output MUST validate against JobRequirements; no invented fields.
    - Falls back to pure `extract_job_requirements` when provider unconfigured or output invalid after retry.
    - Pure sync `job_requirement_extractor` remains for offline tests.
    """
    from pydantic import ValidationError

    from agent.llm.client import LLMClient, LLMNotConfigured
    from agent.llm.tracing import make_tracer

    baseline = extract_job_requirements(state.job_description)
    client = LLMClient.for_job_extractor(tracer=make_tracer())
    if not client.is_configured():
        return {"requirements": baseline}

    prompt = (
        "Extract job requirements from this job description. Return ONLY JSON matching the schema.\n"
        f"JOB_DESCRIPTION:\n{state.job_description}"
    )
    errors = list(state.errors)
    last_error: Exception | None = None
    for _attempt in range(2):  # schema-validate + one retry
        try:
            raw = await client.complete(
                prompt, system=JOB_EXTRACTOR_SYSTEM, purpose="JobRequirementExtractor"
            )
            requirements = job_requirements_from_json(
                _extract_json(raw), source_text=state.job_description
            )
            return {"requirements": requirements}
        except (
            LLMNotConfigured,
            ValidationError,
            ValueError,
            TypeError,
            KeyError,
            json.JSONDecodeError,
            httpx.HTTPError,
            OSError,
        ) as exc:
            last_error = exc
            continue
    if last_error is not None:
        errors.append(
            f"JobRequirementExtractor LLM failed; used deterministic fallback: {last_error}"
        )
    return {"requirements": baseline, "errors": errors}
