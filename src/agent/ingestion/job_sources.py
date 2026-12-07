from __future__ import annotations

import asyncio
import ipaddress
import re
import socket
from dataclasses import dataclass
from typing import Any
from urllib.parse import urljoin, urlsplit

import httpx

from agent.ingestion.text import ExtractionError, clean_text, html_to_text

_SAFE_PATH_PART = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*$")
_MAX_REDIRECTS = 5
_MAX_FETCH_BYTES = 2_000_000
_MAX_JOB_TEXT = 200_000


@dataclass
class JobPosting:
    """Normalized job description input."""

    text: str
    source_url: str | None
    job_id: str | None
    title: str | None = None
    company: str | None = None


def detect_ats(url: str) -> str:
    host = (urlsplit(url).hostname or "").lower()
    if host == "greenhouse.io" or host.endswith(".greenhouse.io"):
        return "greenhouse"
    if host == "lever.co" or host.endswith(".lever.co"):
        return "lever"
    return "generic"


def _validate_url(url: str) -> str:
    """Reject non-HTTP(S), localhost, and private/link-local/reserved IP targets."""
    parsed = urlsplit(url)
    if parsed.scheme not in {"http", "https"}:
        raise ExtractionError(f"Unsupported URL scheme: {parsed.scheme or '(none)'}")
    host = (parsed.hostname or "").strip().lower()
    if not host:
        raise ExtractionError(f"URL has no host: {url}")
    if host in {"localhost", "localhost.localdomain"} or host.endswith(
        (".local", ".localdomain", ".internal", ".intranet", ".lan", ".corp", ".home")
    ):
        raise ExtractionError(f"Local/private hosts are not allowed: {host}")
    # Single-label hosts (e.g. "metadata") are internal-only; public job hosts use a dot.
    if "." not in host and ":" not in host:
        raise ExtractionError(f"Single-label hosts are not allowed: {host}")
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        return url
    # IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1) must be judged by the mapped address.
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped
    if (
        not ip.is_global
        or ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_reserved
        or ip.is_multicast
        or ip.is_unspecified
    ):
        raise ExtractionError(f"Local/private IPs are not allowed: {host}")
    return url


async def _validate_dns(host: str) -> None:
    """Reject hostnames that resolve to non-public addresses before connecting."""
    try:
        infos = await asyncio.to_thread(socket.getaddrinfo, host, None)
    except socket.gaierror as exc:
        raise ExtractionError(f"Could not resolve host: {host}") from exc
    for info in infos:
        try:
            ip = ipaddress.ip_address(info[4][0])
        except (ValueError, IndexError):
            raise ExtractionError(f"Could not resolve host: {host}") from None
        if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
            ip = ip.ipv4_mapped
        if (
            not ip.is_global
            or ip.is_private
            or ip.is_loopback
            or ip.is_link_local
            or ip.is_multicast
            or ip.is_reserved
            or ip.is_unspecified
        ):
            raise ExtractionError(f"Local/private IPs are not allowed: {host}")


def _is_ip_literal(host: str) -> bool:
    try:
        ipaddress.ip_address(host)
    except ValueError:
        return False
    return True


async def _read_limited(response: httpx.Response, limit: int) -> bytes:
    """Read a response body incrementally so oversized payloads cannot be buffered."""
    declared = response.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > limit:
        raise ExtractionError(f"Job response exceeds size limit ({limit} bytes)")
    chunks: list[bytes] = []
    total = 0
    async for chunk in response.aiter_bytes():
        total += len(chunk)
        if total > limit:
            raise ExtractionError(f"Job response exceeds {limit} bytes")
        chunks.append(chunk)
    return b"".join(chunks)


async def _safe_get(
    client: httpx.AsyncClient, url: str, *, validate_dns: bool = True
) -> httpx.Response:
    """GET with per-hop URL/DNS validation and a body cap, preventing SSRF via redirects."""
    current = _validate_url(url)
    for _ in range(_MAX_REDIRECTS + 1):
        host = (urlsplit(current).hostname or "").lower()
        if validate_dns and host and not _is_ip_literal(host):
            await _validate_dns(host)
        async with client.stream("GET", current, follow_redirects=False) as resp:
            if resp.is_redirect:
                location = resp.headers.get("location")
                if not location:
                    raise ExtractionError(f"Redirect without Location from {current}")
                next_url = _validate_url(urljoin(current, location))
            else:
                body = await _read_limited(resp, _MAX_FETCH_BYTES)
                headers = {
                    key: value
                    for key, value in resp.headers.items()
                    if key.lower() not in {"content-length", "content-encoding"}
                }
                return httpx.Response(
                    resp.status_code, headers=headers, content=body, request=resp.request
                )
        current = next_url
    raise ExtractionError(f"Too many redirects while fetching {url}")


def _safe_part(value: str) -> str:
    if not _SAFE_PATH_PART.match(value):
        raise ExtractionError(f"Unsafe path segment in job URL: {value!r}")
    return value


def _greenhouse_board_and_id(url: str) -> tuple[str, str]:
    parts = [p for p in urlsplit(url).path.split("/") if p]
    # boards.greenhouse.io/{board}/jobs/{id}
    if len(parts) >= 3 and parts[1] == "jobs":
        return _safe_part(parts[0]), _safe_part(parts[2])
    raise ExtractionError(f"Unrecognized Greenhouse URL: {url}")


def _lever_company_and_id(url: str) -> tuple[str, str]:
    parts = [p for p in urlsplit(url).path.split("/") if p]
    # jobs.lever.co/{company}/{id}
    if len(parts) >= 2:
        return _safe_part(parts[0]), _safe_part(parts[1])
    raise ExtractionError(f"Unrecognized Lever URL: {url}")


async def fetch_job(url: str, *, timeout: float = 30.0) -> JobPosting:
    """Fetch + normalize a job from Greenhouse/Lever APIs or strict HTML scraping."""
    try:
        ats = detect_ats(url)
    except ValueError as exc:
        raise ExtractionError(f"Invalid job URL: {url}") from exc
    async with httpx.AsyncClient(
        timeout=timeout,
        follow_redirects=False,
        headers={"User-Agent": "agentic-career-resume-intelligence/0.1"},
    ) as client:
        if ats == "greenhouse":
            board, job_id = _greenhouse_board_and_id(url)
            api = f"https://boards-api.greenhouse.io/v1/boards/{board}/jobs/{job_id}"
            resp = await _safe_get(client, api)
            resp.raise_for_status()
            data: dict[str, Any] = resp.json()
            text = html_to_text(data.get("content", "")) or clean_text(str(data.get("content", "")))
            return JobPosting(
                text=text[:_MAX_JOB_TEXT],
                source_url=url,
                job_id=job_id,
                title=data.get("title"),
                company=board,
            )
        if ats == "lever":
            company, job_id = _lever_company_and_id(url)
            api = f"https://api.lever.co/v0/postings/{company}/{job_id}"
            resp = await _safe_get(client, api)
            resp.raise_for_status()
            data = resp.json()
            parts = [
                data.get("text", ""),
                data.get("descriptionPlain", ""),
                data.get("additionalPlain", ""),
            ]
            text = clean_text("\n".join(p for p in parts if p))
            return JobPosting(
                text=text[:_MAX_JOB_TEXT],
                source_url=url,
                job_id=job_id,
                title=data.get("text"),
                company=company,
            )
        resp = await _safe_get(client, url)
        resp.raise_for_status()
        text = html_to_text(resp.text)
        if not text:
            raise ExtractionError(f"No job description extracted from {url}")
        return JobPosting(text=text[:_MAX_JOB_TEXT], source_url=url, job_id=None)


def normalize_text_job(text: str, *, source: str | None = None) -> JobPosting:
    """Normalize pasted job-description text."""
    cleaned = clean_text(text)
    if not cleaned:
        raise ExtractionError("Empty job description")
    return JobPosting(text=cleaned, source_url=source, job_id=None)
