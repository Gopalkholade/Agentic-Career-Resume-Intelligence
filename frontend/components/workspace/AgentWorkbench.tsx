'use client';

import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCheck,
  CircleDashed,
  FileText,
  Loader2,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  ThumbsDown,
  Workflow,
  X,
} from 'lucide-react';
import { Accordion } from '@/components/ui/accordion';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useWorkspace } from '@/lib/store';
import type { BulletDiff } from '@/lib/types';
import {
  cn,
  countPlaceholders,
  effectiveDiffText,
  hasAnyPlaceholder,
} from '@/lib/utils';
import { AgentTraceTimeline } from './AgentTraceTimeline';
import { KeywordGapMatrix } from './KeywordGapMatrix';
import { ResumeDiffCard } from './ResumeDiffCard';
import { SteeringBar } from './SteeringBar';

const SECTION_ORDER: BulletDiff['section'][] = [
  'summary',
  'experience',
  'projects',
  'skills',
  'education',
  'other',
];
const SECTION_LABEL: Record<BulletDiff['section'], string> = {
  summary: 'Summary',
  experience: 'Experience',
  projects: 'Projects',
  skills: 'Skills',
  education: 'Education',
  other: 'Additional',
};

function phaseBadge(phase: string) {
  switch (phase) {
    case 'analyzing':
      return { tone: 'agent' as const, label: 'running' };
    case 'review':
      return { tone: 'warn' as const, label: 'awaiting review' };
    case 'approved':
      return { tone: 'match' as const, label: 'approved' };
    case 'rejected':
      return { tone: 'danger' as const, label: 'rejected' };
    case 'error':
      return { tone: 'danger' as const, label: 'error' };
    default:
      return { tone: 'outline' as const, label: 'idle' };
  }
}

function MarkdownLite({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1">
      {lines.map((line, index) => {
        const clean = line.trim();
        if (!clean) return <div key={index} className="h-1" />;
        if (clean.startsWith('# ')) {
          return (
            <p key={index} className="text-[12px] font-semibold text-zinc-100">
              {clean.slice(2)}
            </p>
          );
        }
        if (clean.startsWith('## ')) {
          return (
            <p key={index} className="mt-1.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-agent-soft/80">
              {clean.slice(3)}
            </p>
          );
        }
        if (clean.startsWith('- ')) {
          return (
            <p key={index} className="flex gap-1.5 text-[10px] leading-relaxed text-zinc-400">
              <span className="mt-1 size-1 shrink-0 rounded-full bg-zinc-600" />
              {clean.slice(2)}
            </p>
          );
        }
        return (
          <p key={index} className="text-[10px] leading-relaxed text-zinc-400">
            {clean}
          </p>
        );
      })}
    </div>
  );
}

function SkeletonDiff({ index }: { index: number }) {
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-panel/60">
      <div className="flex items-center gap-2 border-b border-line/60 px-3 py-2">
        <div className="h-3 w-16 rounded bg-white/[0.06] shimmer" />
        <div className="h-3 w-40 rounded bg-white/[0.04] shimmer" />
        <div className="ml-auto h-3 w-12 rounded bg-white/[0.04] shimmer" />
      </div>
      <div className="space-y-2 p-3">
        <div className="h-3 w-full rounded bg-white/[0.04] shimmer" />
        <div className="h-3 w-[88%] rounded bg-white/[0.05] shimmer" />
        <div className="h-3 w-[72%] rounded bg-white/[0.035] shimmer" />
        <div className="flex gap-1.5 pt-1">
          <div className="h-4 w-14 rounded bg-white/[0.04] shimmer" />
          <div className="h-4 w-14 rounded bg-white/[0.04] shimmer" />
        </div>
      </div>
      <span className="sr-only">Loading diff {index + 1}</span>
    </div>
  );
}

export function AgentWorkbench() {
  const { activeSession, dispatch, approve, analyze, notify } = useWorkspace();
  const [rejectArmed, setRejectArmed] = useState(false);
  const locked = activeSession.phase === 'approved' || activeSession.phase === 'rejected';

  const diffs = activeSession.diffs;
  const phase = phaseBadge(activeSession.phase);
  const counts = useMemo(
    () => ({
      pending: diffs.filter((diff) => diff.status === 'pending').length,
      accepted: diffs.filter((diff) => diff.status === 'accepted').length,
      edited: diffs.filter((diff) => diff.status === 'edited').length,
      rejected: diffs.filter((diff) => diff.status === 'rejected').length,
      placeholders: countPlaceholders(diffs),
    }),
    [diffs],
  );
  const eligible = diffs.filter(
    (diff) => diff.status === 'pending' && !hasAnyPlaceholder(effectiveDiffText(diff)),
  ).length;
  const decided = counts.accepted + counts.edited + counts.rejected;
  const progress = diffs.length ? (decided / diffs.length) * 100 : 0;
  const activeGap = activeSession.activeGap?.toLowerCase() ?? null;

  const grouped = useMemo(() => {
    return SECTION_ORDER.map((section) => ({
      section,
      items: diffs.filter((diff) => diff.section === section),
    })).filter((group) => group.items.length);
  }, [diffs]);

  const canApprove =
    Boolean(activeSession.generation) &&
    (activeSession.isDemo || Boolean(activeSession.traceId)) &&
    !locked &&
    (activeSession.phase === 'review' || activeSession.phase === 'error');

  function acceptAll() {
    if (locked) {
      notify('warning', 'Review is frozen', 'Re-run the pipeline to make further changes.');
      return;
    }
    if (!eligible) {
      notify('info', 'Nothing to bulk-accept', 'Every pending bullet has an unresolved placeholder.');
      return;
    }
    dispatch({ type: 'ACCEPT_ALL_VERIFIED' });
    notify('success', `${eligible} verified bullet${eligible === 1 ? '' : 's'} accepted`, 'Placeholder bullets were skipped.');
  }

  function rejectOutput() {
    if (!rejectArmed) {
      setRejectArmed(true);
      notify('warning', 'Confirm rejection', 'Click Reject again to record the decision on the server.');
      window.setTimeout(() => setRejectArmed(false), 5000);
      return;
    }
    setRejectArmed(false);
    void approve(false);
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* ------------------------------------------------------------ */}
      {/* Workbench header                                             */}
      {/* ------------------------------------------------------------ */}
      <div className="shrink-0 border-b border-line bg-canvas/70">
        <div className="flex items-center gap-2 px-3 py-2.5">
          <Workflow className="size-3.5 text-zinc-400" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-[12px] font-semibold tracking-tight text-foreground">
                Execution & Diff Review
              </h1>
              <Badge tone={phase.tone} dot className="shrink-0">
                {phase.label}
              </Badge>
            </div>
            <p className="mt-0.5 truncate font-mono text-[9px] uppercase tracking-[0.1em] text-zinc-600">
              {activeSession.isDemo ? 'local sample' : activeSession.traceId ? `trace ${activeSession.traceId}` : 'no trace yet'}
              {activeSession.elapsedMs ? ` · ${(activeSession.elapsedMs / 1000).toFixed(1)}s` : ''}
              {` · ${diffs.length} bullet diffs`}
            </p>
          </div>

          {activeSession.phase === 'approved' ? (
            <Badge tone="match" className="gap-1">
              <Lock className="size-2.5" />
              export unlocked
            </Badge>
          ) : (
            <Button
              size="sm"
              variant="primary"
              onClick={() => void approve(true)}
              disabled={!canApprove}
              className="shrink-0"
            >
              <ShieldCheck className="size-3.5" />
              <span className="hidden sm:inline">Approve & unlock</span>
              <span className="sm:hidden">Approve</span>
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-t border-line/60 px-3 py-1.5">
          <span className="flex items-center gap-1 rounded border border-line bg-black/25 px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-wider text-zinc-500">
            <CircleDashed className="size-2.5 text-warn/70" />
            {counts.pending} pending
          </span>
          <span className="flex items-center gap-1 rounded border border-match/20 bg-match/[0.06] px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-wider text-match/80">
            <CheckCheck className="size-2.5" />
            {counts.accepted} accepted
          </span>
          <span className="flex items-center gap-1 rounded border border-agent/20 bg-agent/[0.06] px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-wider text-agent-soft/80">
            <Sparkles className="size-2.5" />
            {counts.edited} edited
          </span>
          <span className="flex items-center gap-1 rounded border border-danger/20 bg-danger/[0.06] px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-wider text-danger/80">
            <X className="size-2.5" />
            {counts.rejected} rejected
          </span>
          {counts.placeholders ? (
            <button
              type="button"
              onClick={() => {
                const target = diffs.find(
                  (diff) =>
                    (diff.status === 'accepted' || diff.status === 'edited') &&
                    hasAnyPlaceholder(effectiveDiffText(diff)),
                );
                if (target) {
                  document
                    .getElementById(`diff-${target.id}`)
                    ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }
              }}
              className="flex items-center gap-1 rounded border border-warn/30 bg-warn/[0.08] px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-wider text-warn"
            >
              <AlertTriangle className="size-2.5" />
              {counts.placeholders} verify
            </button>
          ) : null}

          <div className="ml-auto flex items-center gap-1">
            <Button
              size="xs"
              variant="ghost"
              onClick={acceptAll}
              disabled={locked || !eligible || !diffs.length}
              title="Accept every pending bullet without a placeholder"
            >
              <CheckCheck className="size-3" />
              <span className="hidden xl:inline">Accept verified</span>
            </Button>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => {
                dispatch({ type: 'REJECT_ALL' });
                notify('info', 'Pending diffs rejected', 'Accepted and edited bullets were kept.');
              }}
              disabled={locked || !counts.pending}
            >
              <X className="size-3" />
              <span className="hidden xl:inline">Reject all</span>
            </Button>
            <Button
              size="xs"
              variant={rejectArmed ? 'danger' : 'ghost'}
              onClick={rejectOutput}
              disabled={activeSession.phase === 'rejected' || activeSession.phase === 'approved'}
            >
              <ThumbsDown className="size-3" />
              <span className="hidden xl:inline">{rejectArmed ? 'Confirm' : 'Reject output'}</span>
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              onClick={() => {
                dispatch({ type: 'RESET_DIFFS' });
                notify('info', 'Diff state reset', 'All bullets are pending again.');
              }}
              disabled={locked || !diffs.length}
              aria-label="Reset all diffs"
              title="Reset all diffs"
            >
              <RotateCcw className="size-3" />
            </Button>
          </div>

          <div className="h-1 w-full overflow-hidden rounded-full bg-zinc-900">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-500 via-indigo-500 to-emerald-500 transition-[width] duration-500"
              style={{ width: `${Math.max(2, progress)}%` }}
            />
          </div>
        </div>
      </div>

      {/* ------------------------------------------------------------ */}
      {/* Scrollable review surface                                     */}
      {/* ------------------------------------------------------------ */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="space-y-3 p-3">
          {activeSession.phase === 'approved' ? (
            <div className="flex items-start gap-2 rounded-xl border border-match/25 bg-match/[0.06] px-3 py-2.5">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-match" />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium text-match">Output approved · export unlocked</p>
                <p className="mt-0.5 text-[10px] leading-relaxed text-zinc-400">
                  {activeSession.isDemo
                    ? 'Sample session approval is local. Use Export → PDF to open the print dialog.'
                    : 'The server recorded your approval. Export → PDF now calls /finalize and downloads the approved PDF. The review is frozen for this trace — re-run to make further changes.'}
                </p>
              </div>
            </div>
          ) : null}

          {activeSession.phase === 'rejected' ? (
            <div className="flex items-start gap-2 rounded-xl border border-danger/25 bg-danger/[0.06] px-3 py-2.5">
              <X className="mt-0.5 size-4 shrink-0 text-danger" />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium text-danger">Output rejected</p>
                <p className="mt-0.5 text-[10px] leading-relaxed text-zinc-400">
                  Nothing is exportable for this trace and the decision is final on the server. Adjust the
                  inputs or steering instruction, then run the pipeline again.
                </p>
              </div>
              <Button size="xs" variant="outline" onClick={() => void analyze()} className="shrink-0">
                <RefreshCw className="size-3" />
                Re-run
              </Button>
            </div>
          ) : null}

          {counts.placeholders ? (
            <div className="flex items-start gap-2 rounded-xl border border-warn/30 bg-warn/[0.06] px-3 py-2.5">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn" />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium text-warn">Verification guardrail is blocking approval</p>
                <p className="mt-0.5 text-[10px] leading-relaxed text-zinc-400">
                  {counts.placeholders} accepted bullet{counts.placeholders === 1 ? '' : 's'} still contain an
                  unresolved metric placeholder. Replace it with a verified value or reject the bullet.
                </p>
              </div>
              <Button
                size="xs"
                variant="outline"
                onClick={() => {
                  const target = diffs.find(
                    (diff) =>
                      (diff.status === 'accepted' || diff.status === 'edited') &&
                      hasAnyPlaceholder(effectiveDiffText(diff)),
                  );
                  if (target) {
                    document
                      .getElementById(`diff-${target.id}`)
                      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  }
                }}
              >
                Fix
              </Button>
            </div>
          ) : null}

          <AgentTraceTimeline />
          <KeywordGapMatrix />

          <div className="flex items-center gap-2 px-0.5 pt-0.5">
            <FileText className="size-3.5 text-zinc-500" />
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-300">
              Section-by-section diff
            </h2>
            <Badge tone="outline" className="ml-auto">
              {decided}/{diffs.length} decided
            </Badge>
          </div>

          {activeSession.phase === 'analyzing' ? (
            <div className="space-y-2">
              <div className="flex items-center gap-2 rounded-lg border border-agent/20 bg-agent/[0.05] px-3 py-2 text-[10px] text-agent-soft">
                <Loader2 className="size-3.5 animate-spin" />
                Agent is rewriting grounded bullets. Diffs will appear when the approval gate opens.
              </div>
              {[0, 1, 2].map((index) => (
                <SkeletonDiff key={index} index={index} />
              ))}
            </div>
          ) : null}

          {activeSession.phase === 'idle' && !diffs.length ? (
            <div className="rounded-xl border border-dashed border-line bg-panel/40 px-4 py-9 text-center">
              <div className="mx-auto grid size-10 place-items-center rounded-xl border border-agent/25 bg-agent/10">
                <Sparkles className="size-5 text-agent-soft" />
              </div>
              <h3 className="mt-3 text-[12px] font-semibold text-zinc-200">No pipeline run yet</h3>
              <p className="mx-auto mt-1 max-w-xs text-[10px] leading-relaxed text-zinc-500">
                Load a master resume and target JD in the left pane, then run the 4-stage pipeline. Every
                rewrite will land here as a reviewable diff.
              </p>
              <div className="mx-auto mt-3 flex max-w-xs items-center justify-center gap-1 font-mono text-[8px] uppercase tracking-wider text-zinc-600">
                <span>deconstruct</span>
                <span>→</span>
                <span>map</span>
                <span>→</span>
                <span>rewrite</span>
                <span>→</span>
                <span>audit</span>
              </div>
            </div>
          ) : null}

          {activeSession.phase !== 'analyzing' && activeSession.phase !== 'idle' && !diffs.length ? (
            <div className="rounded-xl border border-line bg-panel/60 p-4">
              <div className="flex items-center gap-2">
                <AlertTriangle className="size-3.5 text-warn" />
                <p className="text-[11px] font-medium text-zinc-300">No diffable bullets returned</p>
              </div>
              <p className="mt-1 text-[10px] leading-relaxed text-zinc-500">
                The backend responded without resume sections. Check the trace errors or paste a richer
                master resume with section headings and bullet lines.
              </p>
              {activeSession.generation?.resume_markdown ? (
                <pre className="mt-2 max-h-40 overflow-auto rounded-lg border border-line bg-black/30 p-2 font-mono text-[9px] leading-relaxed text-zinc-400">
                  {activeSession.generation.resume_markdown}
                </pre>
              ) : null}
            </div>
          ) : null}

          {grouped.map((group) => (
            <div key={group.section} className="space-y-2">
              <div className="flex items-center gap-2 px-0.5">
                <span className="font-mono text-[8px] uppercase tracking-[0.16em] text-zinc-600">
                  {SECTION_LABEL[group.section]}
                </span>
                <span className="h-px flex-1 bg-line/70" />
                <span className="font-mono text-[8px] uppercase tracking-wider text-zinc-600">
                  {group.items.length} diff{group.items.length === 1 ? '' : 's'}
                </span>
              </div>
              {group.items.map((diff) => {
                const highlighted =
                  activeGap != null &&
                  `${diff.proposedText} ${diff.editedText ?? ''} ${diff.matchedKeywords.join(' ')}`
                    .toLowerCase()
                    .includes(activeGap);
                return (
                  <ResumeDiffCard key={diff.id} diff={diff} highlighted={highlighted} locked={locked} />
                );
              })}
            </div>
          ))}

          {activeSession.generation?.cover_letter_markdown ? (
            <Accordion
              title="Cover letter draft"
              subtitle="Grounded in the same verified facts · exported after approval"
              icon={<FileText className="size-3.5" />}
              defaultOpen={false}
              badge={<Badge tone="agent">generated</Badge>}
            >
              <MarkdownLite text={activeSession.generation.cover_letter_markdown} />
            </Accordion>
          ) : null}

          {activeSession.errors.length ? (
            <div className="rounded-xl border border-danger/25 bg-danger/[0.05] p-3">
              <p className="flex items-center gap-1.5 text-[11px] font-medium text-danger">
                <AlertTriangle className="size-3.5" />
                Backend warnings
              </p>
              <ul className="mt-1.5 space-y-1">
                {activeSession.errors.map((error) => (
                  <li key={error} className="flex items-start gap-1.5 text-[10px] leading-relaxed text-danger/80">
                    <span className="mt-1 size-1 shrink-0 rounded-full bg-danger/60" />
                    {error}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="h-1" />
        </div>
      </div>

      <SteeringBar />
    </div>
  );
}
