import {
  AlignmentType,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  TextRun,
} from 'docx';
import { finalizePdf } from './api';
import { fontLabel } from './fonts';
import type { Session } from './types';
import {
  buildAcceptedMarkdown,
  buildLatex,
  getOriginalPreviewSections,
  getPreviewSections,
} from './utils';

function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
}

export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function downloadFinalPdf(session: Session): Promise<string | null> {
  if (!session.traceId) throw new Error('This session has no server trace id.');
  const { blob, artifactId } = await finalizePdf(session.traceId, {
    font: session.fontId,
    template: session.template,
    scale: session.fontScale,
  });
  saveBlob(blob, `${slug(session.role || 'resume')}-${slug(session.company || 'tailored')}.pdf`);
  return artifactId;
}

export async function downloadDocx(session: Session): Promise<void> {
  const preview = getPreviewSections(session.generation, session.diffs, session.inputs.resumeText);
  const sections = preview.length ? preview : getOriginalPreviewSections(session.inputs.resumeText);
  const title = session.requirements?.title || session.role || 'Tailored Resume';

  const children: Paragraph[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 240 },
      children: [new TextRun({ text: title, bold: true, size: 34 })],
    }),
  ];

  for (const section of sections) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 220, after: 90 },
        children: [
          new TextRun({ text: section.heading.toUpperCase(), bold: true, size: 23, color: '4F46E5' }),
        ],
      }),
    );
    for (const bullet of section.bullets) {
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          spacing: { after: 60 },
          children: [new TextRun({ text: bullet.text, size: 21 })],
        }),
      );
    }
  }

  const cover = session.generation?.cover_letter_markdown?.trim();
  if (cover) {
    children.push(
      new Paragraph({
        pageBreakBefore: true,
        alignment: AlignmentType.CENTER,
        spacing: { after: 220 },
        children: [new TextRun({ text: 'Cover Letter', bold: true, size: 32 })],
      }),
    );
    for (const line of cover.split('\n')) {
      const clean = line.replace(/^#+\s*/, '').trim();
      if (!clean) {
        children.push(new Paragraph({ spacing: { after: 80 }, children: [] }));
        continue;
      }
      children.push(
        new Paragraph({
          spacing: { after: 90 },
          children: [new TextRun({ text: clean, size: 21 })],
        }),
      );
    }
  }

  const doc = new Document({
    creator: 'Agentic Career & Resume Intelligence',
    title,
    description: 'Human-approved tailored resume generated from verified facts.',
    styles: {
      default: {
        document: {
          run: { font: fontLabel(session.fontId) },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            margin: { top: 720, bottom: 720, left: 720, right: 720 },
          },
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  saveBlob(blob, `${slug(session.role || 'resume')}-${slug(session.company || 'tailored')}.docx`);
}

export function downloadMarkdown(session: Session): void {
  const markdown = buildAcceptedMarkdown(session);
  saveBlob(
    new Blob([markdown], { type: 'text/markdown;charset=utf-8' }),
    `${slug(session.role || 'resume')}-${slug(session.company || 'tailored')}.md`,
  );
}

export function downloadLatex(session: Session): void {
  const latex = buildLatex(session);
  saveBlob(
    new Blob([latex], { type: 'application/x-tex;charset=utf-8' }),
    `${slug(session.role || 'resume')}-${slug(session.company || 'tailored')}.tex`,
  );
}

export async function copyToClipboard(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  document.execCommand('copy');
  area.remove();
}

export function printPreview(): void {
  window.print();
}
