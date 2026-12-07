from __future__ import annotations

import html
import re
from html.parser import HTMLParser
from urllib.parse import parse_qs, unquote, urlsplit

JOB_ID_QUERY_KEYS = ("gh_jid", "job_id", "jobid", "jid", "id")
WINDOWS_RESERVED = {
    "CON",
    "PRN",
    "AUX",
    "NUL",
    *(f"COM{n}" for n in range(1, 10)),
    *(f"LPT{n}" for n in range(1, 10)),
}
BLOCK_TAGS = {
    "p",
    "div",
    "li",
    "ul",
    "ol",
    "br",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "tr",
    "td",
    "th",
    "table",
    "section",
    "article",
    "blockquote",
    "pre",
    "header",
    "footer",
    "hr",
    "dl",
    "dt",
    "dd",
    "address",
    "figure",
    "figcaption",
}


class ExtractionError(RuntimeError):
    """Raised when no job description could be extracted."""


def safe_filename_part(value: str, *, fallback: str) -> str:
    """Ported from nascript/extract_job_descriptions.py + generate_resumes.py."""
    value = html.unescape(value or "")
    value = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "-", value)
    value = value.replace("\xa0", " ")
    value = re.sub(r"\s+", " ", value).strip(" .")
    value = value[:110].rstrip(" .")
    if not value:
        value = fallback
    if value.upper() in WINDOWS_RESERVED:
        value = f"_{value}"
    return value


def safe_filename(value: str, *, fallback: str = "unknown", max_len: int = 80) -> str:
    part = safe_filename_part(value, fallback=fallback)
    return part[:max_len].rstrip(" .") or fallback


def extract_job_id(url: str) -> str:
    parsed = urlsplit(url)
    query = parse_qs(parsed.query)
    for key in JOB_ID_QUERY_KEYS:
        values = query.get(key)
        if values and values[0].strip():
            return unquote(values[0]).strip()
    parts = [unquote(p).strip() for p in parsed.path.split("/") if p.strip()]
    if not parts:
        raise ExtractionError(f"No job id in URL: {url}")
    if parts[-1].lower() in {"apply", "application"} and len(parts) > 1:
        parts.pop()
    return parts[-1]


def clean_text(text: str) -> str:
    text = html.unescape(text)
    text = text.replace("\xa0", " ").replace("\u200b", "").replace("\u00ad", "")
    text = text.replace("\r\n", "\n").replace("\r", "\n").replace("\x0c", "\n").replace("\t", " ")
    lines = [re.sub(r"[ \t]+", " ", ln).strip() for ln in text.split("\n")]
    out: list[str] = []
    blank = 0
    for ln in lines:
        if ln == "":
            blank += 1
            if blank <= 1:
                out.append("")
        else:
            blank = 0
            out.append(ln)
    return "\n".join(out).strip()


class _TextExtractor(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self._skip = 0
        self._parts: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in {"script", "style", "noscript", "svg"}:
            self._skip += 1
        if tag in BLOCK_TAGS and not self._skip:
            self._parts.append("\n")

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        # Void tags like <img/> never emit endtag; treat as no text content.
        if tag in BLOCK_TAGS and not self._skip:
            self._parts.append("\n")

    def handle_endtag(self, tag: str) -> None:
        if tag in {"script", "style", "noscript", "svg"} and self._skip:
            self._skip -= 1
        if tag in BLOCK_TAGS and not self._skip:
            self._parts.append("\n")

    def handle_data(self, data: str) -> None:
        if not self._skip:
            self._parts.append(data)

    def text(self) -> str:
        return clean_text("".join(self._parts))


def html_to_text(fragment: str | None) -> str:
    if not fragment or not fragment.strip():
        return ""
    parser = _TextExtractor()
    parser.feed(fragment)
    parser.close()
    return parser.text()
