import type { FontId } from './types';

/**
 * Resume typefaces shared by the preview and the backend PDF.
 *
 * The TTF files live in `public/fonts/` (browser) and `src/agent/assets/fonts/`
 * (ReportLab). Both copies must stay identical so what you approve is what the
 * recruiter receives. Lato is the default because it is a neutral, humanist
 * sans with clean ATS text extraction.
 */
export const DEFAULT_FONT_ID: FontId = 'lato';

export interface ResumeFont {
  id: FontId;
  label: string;
  detail: string;
  stack: string;
  category: 'sans' | 'serif';
}

export const RESUME_FONTS: readonly ResumeFont[] = [
  {
    id: 'lato',
    label: 'Lato',
    detail: 'Humanist sans · default',
    stack: '"Lato", "Segoe UI", Arial, sans-serif',
    category: 'sans',
  },
  {
    id: 'carlito',
    label: 'Carlito',
    detail: 'Calibri-metric sans',
    stack: '"Carlito", Calibri, Arial, sans-serif',
    category: 'sans',
  },
  {
    id: 'pt-serif',
    label: 'PT Serif',
    detail: 'Transitional serif',
    stack: '"PT Serif", Georgia, "Times New Roman", serif',
    category: 'serif',
  },
  {
    id: 'crimson-text',
    label: 'Crimson Text',
    detail: 'Old-style serif',
    stack: '"Crimson Text", Garamond, Georgia, serif',
    category: 'serif',
  },
];

const FONT_BY_ID = new Map<FontId, ResumeFont>(RESUME_FONTS.map((font) => [font.id, font]));

export function isFontId(value: unknown): value is FontId {
  return typeof value === 'string' && FONT_BY_ID.has(value as FontId);
}

export function fontStack(id: FontId | undefined): string {
  return (id ? FONT_BY_ID.get(id) : undefined)?.stack ?? (FONT_BY_ID.get(DEFAULT_FONT_ID) as ResumeFont).stack;
}

export function fontLabel(id: FontId | undefined): string {
  return (id ? FONT_BY_ID.get(id) : undefined)?.label ?? (FONT_BY_ID.get(DEFAULT_FONT_ID) as ResumeFont).label;
}
