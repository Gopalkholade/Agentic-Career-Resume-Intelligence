'use client';

import { useMemo } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FileSearch,
  Mail,
  Phone,
  ScanLine,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { useWorkspace } from '@/lib/store';
import type { PreviewBullet, Session } from '@/lib/types';
import {
  cn,
  getOriginalPreviewSections,
  getPreviewSections,
  isPlaceholderText,
  keywordsPresentIn,
} from '@/lib/utils';

type LineKind = 'name' | 'headline' | 'contact' | 'heading' | 'bullet' | 'blank';

interface XRayLine {
  kind: LineKind;
  text: string;
  status?: PreviewBullet['status'];
  diffId?: string;
  index: number;
}

const kindLabel: Record<LineKind, string> = {
  name: 'name',
  headline: 'title',
  contact: 'contact',
  heading: 'section',
  bullet: 'bullet',
  blank: '',
};

function highlightKeywords(text: string, keywords: string[]): React.ReactNode {
  if (!keywords.length) return text;
  const sorted = [...keywords].filter(Boolean).sort((a, b) => b.length - a.length);
  if (!sorted.length) return text;
  const pattern = sorted
    .map((keyword) => keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');
  const parts = text.split(new RegExp(`(${pattern})`, 'gi'));
  return parts.map((part, index) =>
    sorted.some((keyword) => keyword.toLowerCase() === part.toLowerCase()) ? (
      <mark
        key={index}
        className="rounded-[2px] bg-emerald-500/15 px-px text-emerald-300"
      >
        {part}
      </mark>
    ) : (
      <span key={index}>{part}</span>
    ),
  );
}

function buildLines(session: Session): XRayLine[] {
  const generated = getPreviewSections(session.generation, session.diffs, session.inputs.resumeText);
  const sections = generated.length ? generated : getOriginalPreviewSections(session.inputs.resumeText);
  const rawHeader = session.inputs.resumeText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 3);

  const lines: XRayLine[] = [];
  let index = 0;
  const push = (line: Omit<XRayLine, 'index'>) => {
    lines.push({ ...line, index });
    index += 1;
  };

  rawHeader.forEach((text, position) => {
    push({ kind: position === 0 ? 'name' : position === 1 ? 'headline' : 'contact', text });
  });
  push({ kind: 'blank', text: '' });

  for (const section of sections) {
    push({ kind: 'heading', text: section.heading.toUpperCase() });
    for (const bullet of section.bullets) {
      push({
        kind: 'bullet',
        text: bullet.text,
        status: bullet.status,
        diffId: bullet.diffId,
      });
    }
    push({ kind: 'blank', text: '' });
  }

  return lines;
}

function StatCell({
  label,
  value,
  tone = 'neutral',
  icon,
}: {
  label: string;
  value: string | number;
  tone?: 'neutral' | 'match' | 'warn' | 'danger' | 'agent';
  icon?: React.ReactNode;
}) {
  const tones = {
    neutral: 'text-zinc-200 border-line',
    match: 'text-match border-match/25',
    warn: 'text-warn border-warn/25',
    danger: 'text-danger border-danger/25',
    agent: 'text-agent-soft border-agent/25',
  } as const;
  return (
    <div className={cn('rounded-md border bg-black/30 px-2 py-1.5', tones[tone])}>
      <div className="flex items-center gap-1 font-mono text-[8px] uppercase tracking-wider text-zinc-500">
        {icon}
        {label}
      </div>
      <p className={cn('mt-0.5 font-mono text-[13px] font-semibold tabular-nums', tones[tone])}>{value}</p>
    </div>
  );
}

export function AtsXRay({ session }: { session: Session }) {
  const { keywordGaps } = session;
  const { setActiveGap } = useWorkspace();

  const lines = useMemo(() => buildLines(session), [session]);
  const bodyText = useMemo(() => lines.map((line) => line.text).join(' '), [lines]);

  const metrics = useMemo(() => {
    const bullets = lines.filter((line) => line.kind === 'bullet');
    const words = bodyText.trim() ? bodyText.trim().split(/\s+/).length : 0;
    const avgChars = bullets.length
      ? Math.round(bullets.reduce((sum, line) => sum + line.text.length, 0) / bullets.length)
      : 0;
    const longLines = lines.filter((line) => line.kind === 'bullet' && line.text.length > 190).length;
    const placeholders = lines.filter(
      (line) => line.kind === 'bullet' && isPlaceholderText(line.text),
    ).length;
    return {
      bullets: bullets.length,
      words,
      avgChars,
      longLines,
      placeholders,
      lines: lines.filter((line) => line.kind !== 'blank').length,
    };
  }, [lines, bodyText]);

  const contact = useMemo(
    () => ({
      email: /[\w.+-]+@[\w-]+\.[\w.]+/.test(bodyText),
      phone: /(\+?\d[\d\s().-]{7,}\d)/.test(bodyText),
      link: /(linkedin\.com|github\.com|https?:\/\/)/i.test(bodyText),
    }),
    [bodyText],
  );

  const headings = useMemo(
    () => lines.filter((line) => line.kind === 'heading').map((line) => line.text),
    [lines],
  );

  const matchedKeywords = useMemo(
    () =>
      keywordGaps
        .filter((gap) => gap.status === 'matched')
        .map((gap) => gap.keyword)
        .filter((keyword) => keywordsPresentIn(bodyText, [keyword]).length > 0),
    [keywordGaps, bodyText],
  );

  const warnings = useMemo(() => {
    const items: Array<{ tone: 'warn' | 'danger' | 'info'; text: string }> = [];
    if (metrics.placeholders) {
      items.push({
        tone: 'danger',
        text: `${metrics.placeholders} unresolved [X] placeholder${metrics.placeholders === 1 ? '' : 's'} — parsers will index the literal bracket text.`,
      });
    }
    if (metrics.longLines) {
      items.push({
        tone: 'warn',
        text: `${metrics.longLines} bullet${metrics.longLines === 1 ? '' : 's'} exceed 190 characters; recruiters skim and some ATS fields truncate.`,
      });
    }
    if (!contact.email) items.push({ tone: 'warn', text: 'No email address detected in the parsed header.' });
    if (!contact.phone) items.push({ tone: 'info', text: 'No phone number detected (optional for most ATS).' });
    if (!contact.link) items.push({ tone: 'info', text: 'No portfolio, GitHub, or LinkedIn URL detected.' });
    if (!headings.some((heading) => /skill/i.test(heading))) {
      items.push({ tone: 'warn', text: 'No SKILLS section detected — keyword parsers rely on an explicit skills block.' });
    }
    if (metrics.avgChars > 165) {
      items.push({
        tone: 'warn',
        text: `Average bullet is ${metrics.avgChars} chars; aim for 110–160 for scanner-friendly density.`,
      });
    }
    return items;
  }, [metrics, contact, headings]);

  return (
    <div className="flex h-full min-h-0 flex-col ats-xray">
      <div className="flex shrink-0 items-center gap-2 border-b border-emerald-500/15 px-3 py-2">
        <ScanLine className="size-3.5 text-emerald-400" />
        <div className="min-w-0 flex-1">
          <p className="font-mono text-[9px] font-semibold uppercase tracking-[0.18em] text-emerald-300">
            ATS X-Ray
          </p>
          <p className="mt-0.5 font-mono text-[8px] uppercase tracking-[0.1em] text-emerald-300/50">
            plain-text parse · no layout styling
          </p>
        </div>
        <Badge tone="match" className="shrink-0 gap-1 border-emerald-500/30 bg-emerald-500/10 text-emerald-300">
          <Eye className="size-2.5" />
          parser view
        </Badge>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="space-y-3 p-3">
          <div className="grid grid-cols-4 gap-1.5">
            <StatCell label="lines" value={metrics.lines} />
            <StatCell label="bullets" value={metrics.bullets} />
            <StatCell label="words" value={metrics.words} />
            <StatCell
              label="avg chars"
              value={metrics.avgChars}
              tone={metrics.avgChars > 165 ? 'warn' : 'match'}
            />
          </div>

          <div className="rounded-lg border border-emerald-500/15 bg-black/40">
            <div className="flex items-center justify-between border-b border-emerald-500/10 px-2.5 py-1.5">
              <span className="font-mono text-[8px] uppercase tracking-[0.16em] text-emerald-300/70">
                parsed text buffer
              </span>
              <span className="font-mono text-[8px] text-emerald-300/40">
                {metrics.words} tokens
              </span>
            </div>
            <div className="max-h-[52vh] overflow-auto p-2">
              <pre className="font-mono text-[9.5px] leading-[1.55] text-zinc-300">
                {lines.map((line) => {
                  if (line.kind === 'blank') {
                    return (
                      <div key={line.index} className="flex">
                        <span className="w-7 shrink-0 select-none pr-1.5 text-right text-zinc-700">
                          {line.index + 1}
                        </span>
                        <span className="flex-1">&nbsp;</span>
                      </div>
                    );
                  }
                  return (
                    <div
                      key={line.index}
                      className={cn(
                        'group flex rounded-sm transition-colors',
                        line.kind === 'heading' && 'bg-emerald-500/[0.04]',
                        line.diffId && 'cursor-pointer hover:bg-emerald-500/[0.08]',
                      )}
                      onClick={
                        line.diffId
                          ? () => {
                              setActiveGap(null);
                              document
                                .getElementById(`diff-${line.diffId}`)
                                ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                            }
                          : undefined
                      }
                    >
                      <span className="w-7 shrink-0 select-none pr-1.5 text-right text-zinc-700">
                        {line.index + 1}
                      </span>
                      <span
                        className={cn(
                          'w-14 shrink-0 select-none pr-1.5 text-[8px] uppercase tracking-wider',
                          line.kind === 'heading'
                            ? 'text-emerald-400/70'
                            : line.kind === 'name'
                              ? 'text-indigo-300/60'
                              : 'text-zinc-700',
                        )}
                      >
                        {kindLabel[line.kind]}
                      </span>
                      <span
                        className={cn(
                          'min-w-0 flex-1 whitespace-pre-wrap break-words',
                          line.kind === 'heading' && 'font-semibold text-emerald-300',
                          line.kind === 'name' && 'font-semibold text-zinc-100',
                          line.kind === 'headline' && 'text-zinc-300',
                          line.kind === 'contact' && 'text-zinc-400',
                          line.kind === 'bullet' && 'pl-2 text-zinc-300',
                          line.kind === 'bullet' && 'before:mr-1 before:content-["›"] before:text-emerald-500/60',
                        )}
                      >
                        {line.kind === 'bullet' ? highlightKeywords(line.text, matchedKeywords) : line.text}
                        {line.status && line.status !== 'unchanged' ? (
                          <span
                            className={cn(
                              'ml-1.5 rounded border px-1 align-middle font-mono text-[7px] uppercase tracking-wider',
                              line.status === 'accepted' && 'border-emerald-500/30 text-emerald-400/72',
                              line.status === 'edited' && 'border-indigo-500/30 text-indigo-300/72',
                              line.status === 'pending' && 'border-amber-500/30 text-amber-400/72',
                            )}
                          >
                            {line.status}
                          </span>
                        ) : null}
                      </span>
                    </div>
                  );
                })}
              </pre>
            </div>
          </div>

          <div className="rounded-lg border border-line bg-black/25 p-2.5">
            <p className="flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.14em] text-zinc-500">
              <FileSearch className="size-2.5" />
              contact & section detection
            </p>
            <div className="mt-1.5 grid grid-cols-3 gap-1.5">
              {[
                { label: 'email', ok: contact.email, icon: <Mail className="size-2.5" /> },
                { label: 'phone', ok: contact.phone, icon: <Phone className="size-2.5" /> },
                { label: 'link', ok: contact.link, icon: <FileSearch className="size-2.5" /> },
              ].map((item) => (
                <div
                  key={item.label}
                  className={cn(
                    'flex items-center gap-1.5 rounded-md border px-1.5 py-1 font-mono text-[9px] uppercase tracking-wider',
                    item.ok
                      ? 'border-match/25 bg-match/[0.06] text-match'
                      : 'border-line bg-black/20 text-zinc-600',
                  )}
                >
                  {item.icon}
                  {item.label}
                  {item.ok ? <CheckCircle2 className="ml-auto size-2.5" /> : <XCircle className="ml-auto size-2.5" />}
                </div>
              ))}
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {headings.map((heading) => (
                <span
                  key={heading}
                  className="rounded border border-emerald-500/20 bg-emerald-500/[0.06] px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-wider text-emerald-300/80"
                >
                  {heading}
                </span>
              ))}
              {!headings.length ? (
                <span className="font-mono text-[8px] uppercase tracking-wider text-zinc-600">
                  no sections parsed
                </span>
              ) : null}
            </div>
          </div>

          <div className="rounded-lg border border-line bg-black/25 p-2.5">
            <div className="flex items-center justify-between">
              <p className="flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.14em] text-zinc-500">
                <ScanLine className="size-2.5" />
                keyword scan · {matchedKeywords.length}/{keywordGaps.length} matched
              </p>
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {keywordGaps.length ? (
                keywordGaps.map((gap) => {
                  const present = keywordsPresentIn(bodyText, [gap.keyword]).length > 0;
                  return (
                    <button
                      key={`${gap.keyword}-${gap.status}`}
                      type="button"
                      onClick={() => setActiveGap(gap.keyword)}
                      className={cn(
                        'rounded border px-1.5 py-0.5 font-mono text-[8px] tracking-wide transition-colors',
                        gap.status === 'matched'
                          ? 'border-match/30 bg-match/10 text-match hover:bg-match/20'
                          : gap.status === 'partial'
                            ? 'border-warn/30 bg-warn/10 text-warn hover:bg-warn/20'
                            : 'border-danger/25 bg-danger/[0.07] text-danger/80 hover:bg-danger/15',
                        present && 'underline decoration-dotted underline-offset-2',
                      )}
                      title={present ? 'Present in parsed text' : 'Not present in parsed text'}
                    >
                      {gap.keyword}
                    </button>
                  );
                })
              ) : (
                <span className="font-mono text-[8px] uppercase tracking-wider text-zinc-600">
                  no keyword matrix yet
                </span>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-line bg-black/25 p-2.5">
            <div className="flex items-center justify-between">
              <p className="flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.14em] text-zinc-500">
                <AlertTriangle className="size-2.5" />
                parser warnings
              </p>
              <Badge tone={warnings.length ? 'warn' : 'match'}>{warnings.length}</Badge>
            </div>
            {warnings.length ? (
              <ul className="mt-1.5 space-y-1">
                {warnings.map((warning) => (
                  <li
                    key={warning.text}
                    className={cn(
                      'flex items-start gap-1.5 rounded border px-1.5 py-1 text-[9px] leading-snug',
                      warning.tone === 'danger'
                        ? 'border-danger/25 bg-danger/[0.05] text-danger/85'
                        : warning.tone === 'warn'
                          ? 'border-warn/25 bg-warn/[0.05] text-warn/85'
                          : 'border-line bg-white/[0.02] text-zinc-400',
                    )}
                  >
                    <AlertTriangle className="mt-0.5 size-2.5 shrink-0" />
                    {warning.text}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1.5 flex items-center gap-1.5 text-[9px] text-match">
                <CheckCircle2 className="size-2.5" />
                No parser risks detected in the accepted text.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
