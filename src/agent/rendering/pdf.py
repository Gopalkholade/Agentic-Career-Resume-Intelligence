"""Typographic PDF rendering for accepted resume Markdown.

Uses ReportLab Platypus (paragraph flowables) instead of a bare canvas so the
document gets real hierarchy — title, section headings, readable leading, and
hanging bullets — while keeping the text layer flat and single-column, which is
what ATS extraction wants. Long ligatures are irrelevant here because ReportLab
draws glyphs individually; there is no `fi`/`fl` ligature substitution.
"""

from __future__ import annotations

import io
import re
from dataclasses import dataclass
from typing import Any
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import LETTER
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import inch
from reportlab.platypus import HRFlowable, PageBreak, Paragraph, SimpleDocTemplate, Spacer

from .fonts import DEFAULT_FONT_ID, FONT_SPECS, register_font

TEMPLATES: tuple[str, ...] = ("modern", "executive", "academic")
DEFAULT_TEMPLATE = "modern"
DEFAULT_FONT_SCALE = 10.0
MIN_FONT_SCALE = 8.5
MAX_FONT_SCALE = 13.0

_BULLET = re.compile(r"^[-*\u2022]\s+(.*)$")
_HEADING = re.compile(r"^(#{1,3})\s+(.*)$")
_RULE_COLOR = colors.HexColor("#d4d4d8")
_TEXT_COLOR = colors.HexColor("#18181b")
_TITLE_COLOR = colors.HexColor("#111113")


@dataclass(frozen=True)
class _Block:
    kind: str
    text: str


def _parse(markdown: str) -> list[_Block]:
    blocks: list[_Block] = []
    paragraph: list[str] = []

    def flush() -> None:
        if paragraph:
            blocks.append(_Block("paragraph", " ".join(paragraph)))
            paragraph.clear()

    for raw in markdown.splitlines():
        line = raw.strip()
        if not line:
            flush()
            continue
        heading = _HEADING.match(line)
        if heading is not None:
            flush()
            blocks.append(_Block(f"h{len(heading.group(1))}", heading.group(2).strip()))
            continue
        bullet = _BULLET.match(line)
        if bullet is not None:
            flush()
            blocks.append(_Block("bullet", bullet.group(1).strip()))
            continue
        paragraph.append(line)

    flush()
    return blocks


def _styles(font_id: str, template: str, scale: float) -> dict[str, ParagraphStyle]:
    regular, bold = register_font(font_id)
    centered = template == "executive"
    heading_align = TA_CENTER if centered else TA_LEFT
    leading = round(scale * 1.36, 2)

    return {
        "h1": ParagraphStyle(
            "ResumeH1",
            fontName=bold,
            fontSize=round(scale * 1.72, 2),
            leading=round(scale * 1.95, 2),
            alignment=heading_align,
            textColor=_TITLE_COLOR,
            spaceAfter=round(scale * 0.55, 2),
        ),
        "h2": ParagraphStyle(
            "ResumeH2",
            fontName=bold,
            fontSize=round(scale * 1.02, 2),
            leading=round(scale * 1.25, 2),
            alignment=heading_align,
            textColor=_TITLE_COLOR,
            spaceBefore=round(scale * 1.15, 2),
            spaceAfter=round(scale * 0.2, 2),
        ),
        "h3": ParagraphStyle(
            "ResumeH3",
            fontName=bold,
            fontSize=round(scale * 0.96, 2),
            leading=round(scale * 1.2, 2),
            textColor=_TEXT_COLOR,
            spaceBefore=round(scale * 0.5, 2),
            spaceAfter=round(scale * 0.15, 2),
        ),
        "body": ParagraphStyle(
            "ResumeBody",
            fontName=regular,
            fontSize=scale,
            leading=leading,
            alignment=TA_LEFT,
            textColor=_TEXT_COLOR,
            spaceAfter=round(scale * 0.5, 2),
        ),
        "bullet": ParagraphStyle(
            "ResumeBullet",
            fontName=regular,
            fontSize=scale,
            leading=leading,
            alignment=TA_LEFT,
            textColor=_TEXT_COLOR,
            leftIndent=round(scale * 1.15, 2),
            bulletIndent=round(scale * 0.15, 2),
            bulletFontName=regular,
            bulletFontSize=scale,
            spaceAfter=round(scale * 0.3, 2),
        ),
    }


def render_resume_pdf(
    markdown: str,
    *,
    font_id: str = DEFAULT_FONT_ID,
    template: str = DEFAULT_TEMPLATE,
    font_scale: float = DEFAULT_FONT_SCALE,
) -> bytes:
    """Render resume Markdown to PDF bytes. Never adds or rewrites content."""
    if font_id not in FONT_SPECS:
        raise ValueError(f"Unknown font id: {font_id}")
    if template not in TEMPLATES:
        raise ValueError(f"Unknown template: {template}")

    scale = max(MIN_FONT_SCALE, min(MAX_FONT_SCALE, float(font_scale)))
    styles = _styles(font_id, template, scale)
    upper_headings = template in ("executive", "academic")

    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=LETTER,
        leftMargin=0.7 * inch,
        rightMargin=0.7 * inch,
        topMargin=0.6 * inch,
        bottomMargin=0.6 * inch,
        title="Tailored Resume",
        author="Candidate",
        creator="Agentic Career & Resume Intelligence",
    )

    story: list[Any] = []
    seen_content = False

    for block in _parse(markdown):
        if block.kind == "h1":
            is_cover_letter = block.text.strip().lower() == "cover letter"
            if is_cover_letter:
                story.append(PageBreak())
            elif seen_content:
                story.append(Spacer(1, scale * 0.5))
            title = block.text.upper() if template == "executive" else block.text
            story.append(Paragraph(escape(title), styles["h1"]))
        elif block.kind == "h2":
            heading = block.text.upper() if upper_headings else block.text
            story.append(Paragraph(escape(heading), styles["h2"]))
            if template == "modern":
                story.append(
                    HRFlowable(
                        width="100%",
                        thickness=0.5,
                        color=_RULE_COLOR,
                        spaceBefore=0,
                        spaceAfter=scale * 0.5,
                    )
                )
        elif block.kind == "h3":
            story.append(Paragraph(escape(block.text), styles["h3"]))
        elif block.kind == "bullet":
            story.append(Paragraph(escape(block.text), styles["bullet"], bulletText="\u2022"))
        else:
            story.append(Paragraph(escape(block.text), styles["body"]))
        seen_content = True

    if not story:
        story.append(Paragraph("Resume", styles["h1"]))
        story.append(Paragraph("No accepted content was available.", styles["body"]))

    doc.build(story)
    return buffer.getvalue()
