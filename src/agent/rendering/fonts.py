"""Bundled resume typefaces.

We embed open-licensed TTFs (SIL OFL) instead of relying on system fonts, so a
Docker image, a Windows dev box, and the browser preview all render the same
glyphs. Embedding also keeps ATS text extraction stable: the ToUnicode map is
present in the PDF and no font substitution can occur on the recruiter's side.
"""

from __future__ import annotations

from dataclasses import dataclass
from functools import cache
from pathlib import Path

from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

FONT_DIR = Path(__file__).resolve().parent.parent / "assets" / "fonts"

DEFAULT_FONT_ID = "lato"


@dataclass(frozen=True)
class FontSpec:
    id: str
    label: str
    category: str
    regular: str
    bold: str


FONT_SPECS: dict[str, FontSpec] = {
    "lato": FontSpec(
        id="lato",
        label="Lato",
        category="sans",
        regular="Lato-Regular.ttf",
        bold="Lato-Bold.ttf",
    ),
    "carlito": FontSpec(
        id="carlito",
        label="Carlito",
        category="sans",
        regular="Carlito-Regular.ttf",
        bold="Carlito-Bold.ttf",
    ),
    "pt-serif": FontSpec(
        id="pt-serif",
        label="PT Serif",
        category="serif",
        regular="PT_Serif-Web-Regular.ttf",
        bold="PT_Serif-Web-Bold.ttf",
    ),
    "crimson-text": FontSpec(
        id="crimson-text",
        label="Crimson Text",
        category="serif",
        regular="CrimsonText-Regular.ttf",
        bold="CrimsonText-Bold.ttf",
    ),
}

FONT_IDS: tuple[str, ...] = tuple(FONT_SPECS)


def resolve_font_id(value: str | None) -> str | None:
    """Normalize a client-supplied font id, or return None when unknown."""
    if value is None or not value.strip():
        return DEFAULT_FONT_ID
    candidate = value.strip().lower()
    return candidate if candidate in FONT_SPECS else None


@cache
def register_font(font_id: str) -> tuple[str, str]:
    """Register the regular + bold TTF pair once and return their PDF names."""
    spec = FONT_SPECS[font_id]
    regular_name = f"Resume-{spec.id}-Regular"
    bold_name = f"Resume-{spec.id}-Bold"
    registered = set(pdfmetrics.getRegisteredFontNames())

    for name, filename in ((regular_name, spec.regular), (bold_name, spec.bold)):
        if name in registered:
            continue
        path = FONT_DIR / filename
        if not path.is_file():
            raise FileNotFoundError(
                f"Bundled resume font missing: {path}. Reinstall the package with its font assets."
            )
        pdfmetrics.registerFont(TTFont(name, str(path)))

    return regular_name, bold_name
