'use client';

import { useMemo } from 'react';
import { fontStack } from '@/lib/fonts';
import { useWorkspace } from '@/lib/store';
import type { PreviewBullet, PreviewSection, Session } from '@/lib/types';
import {
  cn,
  getOriginalPreviewSections,
  getPreviewSections,
  isPlaceholderPart,
  parseResumeSections,
  placeholderParts,
  sectionKind,
} from '@/lib/utils';

const SECTION_TITLES: Record<PreviewSection['kind'], string> = {
  summary: 'Summary',
  experience: 'Experience',
  projects: 'Projects',
  skills: 'Skills',
  education: 'Education',
  other: 'Additional',
};

function displayName(value: string): string {
  const clean = value.trim();
  if (!clean) return 'Your Name';
  const letters = clean.replace(/[^a-zA-Z]/g, '');
  const isShouty = letters.length > 0 && letters === letters.toUpperCase();
  if (!isShouty) return clean;
  return clean
    .toLowerCase()
    .replace(/(^|[\s-])([a-z])/g, (_match, prefix: string, letter: string) => prefix + letter.toUpperCase());
}

function extractHeader(text: string): { name: string; headline: string; contact: string } {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const sections = parseResumeSections(text);
  const firstHeading = sections[0]?.heading;
  const headerLines: string[] = [];
  for (const line of lines) {
    if (firstHeading && line.toLowerCase() === firstHeading.toLowerCase()) break;
    if (/^[-*•●▪◦\d]/.test(line)) break;
    headerLines.push(line);
    if (headerLines.length >= 3) break;
  }
  const name = displayName(headerLines[0] ?? '');
  const headline = headerLines[1] ?? '';
  const contact = headerLines[2] ?? '';
  return { name, headline, contact };
}

const statusMarker: Record<PreviewBullet['status'], string> = {
  accepted: 'bg-match/70',
  edited: 'bg-agent/80',
  pending: 'bg-warn/70',
  rejected: 'bg-danger/60',
  unchanged: 'bg-transparent',
};

function PaperBullet({
  bullet,
  interactive,
  sectionIndex,
  bulletIndex,
}: {
  bullet: PreviewBullet;
  interactive: boolean;
  sectionIndex: number;
  bulletIndex: number;
}) {
  const { setActiveGap } = useWorkspace();
  const clickable = interactive && Boolean(bullet.diffId);

  function onClick() {
    if (!bullet.diffId) return;
    setActiveGap(null);
    document
      .getElementById(`diff-${bullet.diffId}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  return (
    <li
      data-paper-bullet
      data-status={bullet.status}
      key={`${sectionIndex}-${bulletIndex}`}
      className={cn(
        'group/bullet relative flex gap-[0.4em] pl-[0.9em] transition-colors',
        clickable && 'cursor-pointer rounded-[2px] hover:bg-zinc-100',
      )}
      onClick={clickable ? onClick : undefined}
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      onKeyDown={
        clickable
          ? (event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      title={
        bullet.status === 'pending'
          ? 'Pending review — showing original text'
          : bullet.status === 'rejected'
            ? 'Rejected — showing original text'
            : bullet.status === 'edited'
              ? 'Human-edited — click to open the diff'
              : bullet.status === 'accepted'
                ? 'Accepted — click to open the diff'
                : undefined
      }
    >
      <span
        aria-hidden
        className={cn('absolute left-0 top-[0.55em] h-[0.42em] w-[0.42em] rounded-full', statusMarker[bullet.status])}
      />
      <span className="flex-1">
        {bullet.isPlaceholder ? (
          <PlaceholderInline text={bullet.text} />
        ) : (
          bullet.text
        )}
      </span>
    </li>
  );
}

function PlaceholderInline({ text }: { text: string }) {
  const parts = placeholderParts(text);
  return (
    <>
      {parts.map((part, index) =>
        isPlaceholderPart(part) ? (
          <span
            key={index}
            className="rounded-[2px] bg-amber-100 px-[0.15em] font-mono text-[0.86em] font-semibold text-amber-700 ring-1 ring-amber-300"
          >
            {part}
          </span>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </>
  );
}

export function ResumePaper({
  session,
  interactive = true,
  className,
  style,
  id = 'resume-paper-view',
}: {
  session: Session;
  interactive?: boolean;
  className?: string;
  style?: React.CSSProperties;
  id?: string;
}) {
  const sections = useMemo(() => {
    const generated = getPreviewSections(session.generation, session.diffs, session.inputs.resumeText);
    if (generated.length) return generated;
    return getOriginalPreviewSections(session.inputs.resumeText);
  }, [session.generation, session.diffs, session.inputs.resumeText]);

  const header = useMemo(() => extractHeader(session.inputs.resumeText), [session.inputs.resumeText]);
  const hasContent = sections.length > 0;

  const visibleSections = sections;

  return (
    <article
      id={id}
      className={cn(
        'resume-paper relative w-full px-[7.5%] py-[6.5%] leading-snug',
        session.template === 'executive' && 'template-executive',
        session.template === 'academic' && 'template-academic',
        className,
      )}
      style={{
        fontSize: `${session.fontScale}pt`,
        fontFamily: fontStack(session.fontId),
        ...style,
      }}
    >
      <header
        className={cn(
          'border-b pb-[0.9em]',
          session.template === 'modern' && 'border-zinc-200',
          session.template === 'executive' && 'border-zinc-900 text-center',
          session.template === 'academic' && 'border-zinc-300',
        )}
      >
        <h1
          className={cn(
            'font-semibold leading-none tracking-[-0.01em] text-zinc-900',
            session.template === 'executive' ? 'text-[1.85em] uppercase tracking-[0.08em]' : 'text-[1.72em]',
          )}
        >
          {header.name}
        </h1>
        {header.headline ? (
          <p
            className={cn(
              'mt-[0.45em] font-medium',
              session.template === 'modern' ? 'text-[0.95em] text-indigo-700' : 'text-[0.92em] text-zinc-700',
            )}
          >
            {header.headline}
          </p>
        ) : null}
        {header.contact ? (
          <p className="mt-[0.3em] text-[0.72em] tracking-[0.01em] text-zinc-500">{header.contact}</p>
        ) : null}
      </header>

      {!hasContent ? (
        <div className="mt-[2em] rounded border border-dashed border-zinc-300 px-[1.2em] py-[1.4em] text-center">
          <p className="text-[0.88em] font-medium text-zinc-500">No resume content yet</p>
          <p className="mt-[0.35em] text-[0.76em] leading-relaxed text-zinc-400">
            Paste a master resume or upload a file to populate the paper preview.
          </p>
        </div>
      ) : null}

      {visibleSections.map((section, sectionIndex) => (
        <section key={`${section.heading}-${sectionIndex}`} className="mt-[1.05em]" data-paper-section>
          <div
            className={cn(
              'mb-[0.4em] flex items-baseline gap-[0.6em]',
              session.template === 'executive' && 'justify-center',
            )}
          >
            <h2
              className={cn(
                'text-[0.8em] font-semibold uppercase text-zinc-900',
                session.template === 'modern' && 'tracking-[0.14em]',
                session.template === 'executive' && 'tracking-[0.18em]',
                session.template === 'academic' && 'tracking-[0.06em]',
              )}
            >
              {SECTION_TITLES[section.kind] === section.heading
                ? section.heading
                : section.heading || SECTION_TITLES[section.kind]}
            </h2>
            <span
              className={cn(
                'h-px flex-1',
                session.template === 'executive' ? 'bg-transparent' : 'bg-zinc-200',
              )}
            />
          </div>
          <ul className="space-y-[0.32em] text-[0.86em] leading-[1.42] text-zinc-700">
            {section.bullets.map((bullet, bulletIndex) => (
              <PaperBullet
                key={`${sectionIndex}-${bulletIndex}`}
                bullet={bullet}
                interactive={interactive}
                sectionIndex={sectionIndex}
                bulletIndex={bulletIndex}
              />
            ))}
          </ul>
        </section>
      ))}

      <footer className="mt-[1.4em] flex items-center justify-between border-t border-zinc-200 pt-[0.55em] font-mono text-[0.6em] uppercase tracking-[0.14em] text-zinc-400">
        <span>{session.role || 'Tailored resume'}</span>
        <span>{session.company || 'Confidential'}</span>
      </footer>
    </article>
  );
}

export function paperSectionCount(session: Session): number {
  const generated = getPreviewSections(session.generation, session.diffs, session.inputs.resumeText);
  const sections = generated.length ? generated : getOriginalPreviewSections(session.inputs.resumeText);
  return sections.filter((section) => sectionKind(section.heading) !== 'other').length;
}
