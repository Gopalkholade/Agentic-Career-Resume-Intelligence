from __future__ import annotations

import json

import httpx
import pytest

from agent.ingestion import job_sources
from agent.ingestion.atomic import atomic_write_text
from agent.ingestion.job_sources import _safe_get, detect_ats, fetch_job, normalize_text_job
from agent.ingestion.text import (
    ExtractionError,
    clean_text,
    extract_job_id,
    html_to_text,
    safe_filename,
    safe_filename_part,
)
from agent.profile.facts import facts_from_github_repos, facts_from_resume_text


def test_safe_filename_ported() -> None:
    assert safe_filename_part("a/b\\c:d*e?", fallback="x") == "a-b-c-d-e-"
    assert safe_filename_part("CON", fallback="x") == "_CON"
    assert safe_filename("very long name", fallback="x", max_len=4) == "very"


def test_extract_job_id_ported() -> None:
    assert extract_job_id("https://boards.greenhouse.io/acme/jobs/12345") == "12345"
    assert extract_job_id("https://jobs.lever.co/acme/abc?gh_jid=zzz") == "zzz"
    assert extract_job_id("https://jobs.lever.co/acme/abc/apply") == "abc"


def test_clean_text_and_html_to_text() -> None:
    cleaned = clean_text("a\r\nb   c\n\n\n\nd")
    assert "\n\n\n" not in cleaned  # collapse to at most one blank line
    assert "b c" in cleaned
    assert html_to_text("<p>Hello <b>world</b></p><script>x</script>") == "Hello world"


def test_html_to_text_keeps_content_after_void_tags() -> None:
    # <img> is a void element; it must not swallow the rest of the document.
    assert html_to_text("<p>Before</p><img src='x.png'><p>After</p>") == "Before\n\nAfter"


def test_facts_from_resume_inline_headings() -> None:
    facts = facts_from_resume_text("Skills: Python, FastAPI\nExperience: Acme")
    assert any(f.kind == "skill" and "Python" in f.text for f in facts)
    assert any(f.kind == "employer" and "Acme" in f.text for f in facts)


async def test_fetch_job_rejects_private_urls() -> None:
    with pytest.raises(ExtractionError, match="Local/private"):
        await fetch_job("http://127.0.0.1:8080/job")
    with pytest.raises(ExtractionError, match="Local/private"):
        await fetch_job("http://localhost/job")
    with pytest.raises(ExtractionError, match="Single-label"):
        await fetch_job("http://metadata/job")


@pytest.mark.parametrize(
    "url",
    [
        "http://0.0.0.0/job",
        "http://[::]/job",
        "http://[::ffff:127.0.0.1]/job",
        "http://169.254.169.254/latest/meta-data",
        "http://10.0.0.1/job",
    ],
)
async def test_fetch_job_rejects_internal_ip_literals(url: str) -> None:
    with pytest.raises(ExtractionError, match="Local/private"):
        await fetch_job(url)


async def test_safe_get_rejects_redirect_to_private_host() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(302, headers={"Location": "http://127.0.0.1/secret"}, request=request)

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        with pytest.raises(ExtractionError, match="Local/private"):
            await _safe_get(client, "https://example.com/job", validate_dns=False)


async def test_safe_get_rejects_host_resolving_to_private_ip(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def fake_validate_dns(_host: str) -> None:
        raise ExtractionError("Local/private IPs are not allowed: example.com")

    monkeypatch.setattr(job_sources, "_validate_dns", fake_validate_dns)

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=b"ok", request=request)

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        with pytest.raises(ExtractionError, match="Local/private"):
            await _safe_get(client, "https://example.com/job")


async def test_safe_get_caps_response_body(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(job_sources, "_MAX_FETCH_BYTES", 64)

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=b"x" * 100, request=request)

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        with pytest.raises(ExtractionError, match="exceeds"):
            await _safe_get(client, "https://example.com/job", validate_dns=False)


def test_detect_ats() -> None:
    assert detect_ats("https://boards.greenhouse.io/x/jobs/1") == "greenhouse"
    assert detect_ats("https://jobs.lever.co/x/1") == "lever"
    assert detect_ats("https://example.com/job") == "generic"


def test_normalize_text_job() -> None:
    p = normalize_text_job("  Hello\n\nworld  ", source="x")
    assert p.text == "Hello\n\nworld"


def test_atomic_write_utf8(tmp_path) -> None:
    target = tmp_path / "out.txt"
    atomic_write_text(target, "héllo")
    assert target.read_text(encoding="utf-8") == "héllo"
    assert not (tmp_path / "out.txt.tmp").exists()


def test_facts_from_resume_no_invention() -> None:
    facts = facts_from_resume_text("Skills\nPython\nExperience\nAcme\nEducation\nBSc CS")
    assert facts
    assert all(f.verified for f in facts)
    assert any("Python" in f.text for f in facts)
    assert not any("Google" in f.text for f in facts)


def test_facts_from_github_verified_claimed() -> None:
    repos = [
        {
            "name": "repo",
            "description": "A tool",
            "language": "Python",
            "html_url": "https://github.com/x/repo",
            "topics": ["ml"],
        }
    ]
    facts = facts_from_github_repos(repos)
    assert facts[0].verified is True and facts[0].claimed is False
    assert facts[0].url == "https://github.com/x/repo"
    json.dumps(facts[0].model_dump())  # serializable
