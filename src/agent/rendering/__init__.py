from __future__ import annotations

from .fonts import DEFAULT_FONT_ID, FONT_IDS, FONT_SPECS, FontSpec, register_font, resolve_font_id
from .pdf import (
    DEFAULT_FONT_SCALE,
    DEFAULT_TEMPLATE,
    MAX_FONT_SCALE,
    MIN_FONT_SCALE,
    TEMPLATES,
    render_resume_pdf,
)

__all__ = [
    "DEFAULT_FONT_ID",
    "DEFAULT_FONT_SCALE",
    "DEFAULT_TEMPLATE",
    "FONT_IDS",
    "FONT_SPECS",
    "MAX_FONT_SCALE",
    "MIN_FONT_SCALE",
    "TEMPLATES",
    "FontSpec",
    "register_font",
    "render_resume_pdf",
    "resolve_font_id",
]
