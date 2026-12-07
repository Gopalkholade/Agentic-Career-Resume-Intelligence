'use client';

import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCheck,
  ChevronDown,
  Lock,
  Pencil,
  RotateCcw,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tooltip } from '@/components/ui/tooltip';
import { useWorkspace } from '@/lib/store';
import type { BulletDiff } from '@/lib/types';
import { replacePlaceholders, wordDiff, type DiffSegment } from '@/lib/diff';
import { cn, hasAnyPlaceholder, isPlaceholderPart, placeholderParts } from '@/lib/utils';

const sectionTone: Record<BulletDiff['section'], 'agent' | 'neutral' | 'warn' | 'match'> = {
  summary: 'agent',
  experience: 'neutral',
  projects: 'warn',
  skills: 'match',
  education: 'agent',
  other: 'neutral',
};

function SegmentText({
  segments,
  tone,
  placeholder,
}: {
  segments: DiffSegment[];
  tone: 'original' | 'proposed';
  placeholder?: boolean;
}) {
  return (
    <span className={cn('leading-relaxed', placeholder && 'select-text')}>
      {segments.map((segment, index) => {
        if (segment.type === 'same') {
          return (
            <span key={index} className={tone === 'original' ? 'text-zinc-500' : 'text-zinc-200'}>
              {segment.text}
            </span>
          );
        }
        if (segment.type === 'del') {
          return (
            <span
              key={index}
              className="rounded-sm bg-danger/15 px-0.5 text-danger/90 line-through decoration-danger/70 decoration-1"
            >
              {segment.text}
            </span>
          );
        }
        return (
          <span key={index} className="rounded-sm bg-match/15 px-0.5 font-medium text-match">
            {segment.text}
          </span>
        );
      })}
    </span>
  );
}

function PlaceholderText({ text }: { text: string }) {
  const parts = placeholderParts(text);
  return (
    <>
      {parts.map((part, index) =>
        isPlaceholderPart(part) ? (
          <span
            key={index}
            className="rounded bg-warn/20 px-1 font-mono text-[10px] font-semibold text-warn ring-1 ring-warn/40"
          >
            {part}
          </span>
        ) : (
          <span key={index} className="text-zinc-300">
            {part}
          </span>
        ),
      )}
    </>
  );
}

export function ResumeDiffCard({
  diff,
  highlighted,
  locked = false,
}: {
  diff: BulletDiff;
  highlighted?: boolean;
  locked?: boolean;
}) {
  const { dispatch, notify } = useWorkspace();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(diff.editedText ?? diff.proposedText);
  const [metric, setMetric] = useState('');
  const [rationaleOpen, setRationaleOpen] = useState(false);

  const currentText = diff.editedText ?? diff.proposedText;
  const unresolved = hasAnyPlaceholder(currentText);
  const segments = useMemo(
    () => wordDiff(diff.originalText, diff.editedText ?? diff.proposedText),
    [diff.originalText, diff.editedText, diff.proposedText],
  );

  const statusBadge =
    diff.status === 'accepted'
      ? { tone: 'match' as const, label: 'accepted' }
      : diff.status === 'rejected'
        ? { tone: 'danger' as const, label: 'rejected' }
        : diff.status === 'edited'
          ? { tone: 'agent' as const, label: 'edited' }
          : { tone: 'outline' as const, label: 'pending' };

  function accept() {
    if (locked) return;
    dispatch({ type: 'SET_DIFF_STATUS', id: diff.id, status: 'accepted' });
    if (unresolved) {
      notify(
        'warning',
        'Accepted with an unresolved metric',
        'Approval stays blocked until every [X] placeholder is replaced with a verified number.',
      );
    }
  }

  function applyMetric() {
    if (locked) return;
    if (!metric.trim()) {
      notify('warning', 'Enter a verified value', 'Example: 42 for a [X]% placeholder.');
      return;
    }
    const next = replacePlaceholders(currentText, metric);
    dispatch({ type: 'EDIT_DIFF', id: diff.id, text: next });
    setDraft(next);
    setMetric('');
    notify('success', 'Metric applied', 'The bullet now contains your verified value and counts as edited.');
  }

  return (
    <article
      id={`diff-${diff.id}`}
      className={cn(
        'group scroll-mt-24 overflow-hidden rounded-xl border bg-panel/75 transition-colors',
        highlighted && 'ring-1 ring-agent/50 ring-offset-1 ring-offset-canvas',
        diff.status === 'accepted'
          ? 'border-match/25'
          : diff.status === 'edited'
            ? 'border-agent/30'
            : diff.status === 'rejected'
              ? 'border-danger/20 opacity-80'
              : 'border-line hover:border-zinc-700',
      )}
    >
      <div className="flex items-center gap-2 border-b border-line/60 px-3 py-2">
        <Badge tone={sectionTone[diff.section]} className="shrink-0">
          {diff.section}
        </Badge>
        <p className="min-w-0 flex-1 truncate text-[11px] font-medium text-zinc-300" title={diff.entityTitle}>
          {diff.entityTitle}
        </p>
        {unresolved ? (
          <Tooltip content="Contains a [X] placeholder. Approval is blocked until it is replaced.">
            <Badge tone="warn" className="shrink-0 gap-1">
              <AlertTriangle className="size-2.5" />
              verify
            </Badge>
          </Tooltip>
        ) : null}
        <Badge tone={statusBadge.tone} dot className="shrink-0">
          {statusBadge.label}
        </Badge>
      </div>

      <div className="space-y-2 px-3 py-2.5">
        <div className="rounded-md border border-danger/15 bg-danger/[0.045]">
          <div className="flex items-center gap-1.5 border-b border-danger/10 px-2 py-1 font-mono text-[8px] uppercase tracking-wider text-danger/70">
            <span className="text-[10px] leading-none">−</span>
            original
            {!diff.originalText ? <span className="ml-auto text-zinc-600">new bullet</span> : null}
          </div>
          <div className="px-2 py-1.5 text-[11px]">
            {diff.originalText ? (
              <SegmentText segments={segments.original} tone="original" />
            ) : (
              <span className="font-mono text-[10px] italic text-zinc-600">
                No matching source bullet — new grounded content
              </span>
            )}
          </div>
        </div>

        <div
          className={cn(
            'rounded-md border',
            diff.status === 'accepted'
              ? 'border-match/20 bg-match/[0.045]'
              : 'border-match/15 bg-match/[0.035]',
          )}
        >
          <div className="flex items-center gap-1.5 border-b border-match/10 px-2 py-1 font-mono text-[8px] uppercase tracking-wider text-match/70">
            <span className="text-[10px] leading-none">+</span>
            {diff.status === 'edited' ? 'edited' : 'proposed'}
            {diff.status === 'edited' ? (
              <span className="ml-auto normal-case tracking-normal text-agent-soft/80">human edit</span>
            ) : null}
          </div>
          <div className="px-2 py-1.5 text-[11px]">
            {editing ? (
              <div className="space-y-1.5">
                <textarea
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  rows={4}
                  disabled={locked}
                  className="w-full resize-none rounded border border-line bg-black/30 px-2 py-1.5 text-[11px] leading-relaxed text-zinc-200 outline-none focus:border-agent/70 focus:ring-2 focus:ring-agent/20 disabled:opacity-60"
                  aria-label="Edit proposed bullet"
                />
                <div className="flex items-center justify-end gap-1.5">
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() => {
                      setEditing(false);
                      setDraft(currentText);
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    size="xs"
                    variant="primary"
                    onClick={() => {
                      if (locked) return;
                      dispatch({ type: 'EDIT_DIFF', id: diff.id, text: draft });
                      setEditing(false);
                      notify('success', 'Bullet updated', 'Your edit is marked as reviewed and ready to approve.');
                    }}
                    disabled={!draft.trim() || locked}
                  >
                    Save edit
                  </Button>
                </div>
              </div>
            ) : segments.proposed.length && !diff.editedText ? (
              <SegmentText segments={segments.proposed} tone="proposed" />
            ) : (
              <PlaceholderText text={currentText} />
            )}
          </div>
        </div>

        {unresolved ? (
          <div className="rounded-md border border-warn/30 bg-warn/[0.06] p-2">
            <div className="flex items-start gap-1.5">
              <AlertTriangle className="mt-0.5 size-3 shrink-0 text-warn" />
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-medium text-warn">Verify metric — export guardrail</p>
                <p className="mt-0.5 text-[9px] leading-relaxed text-warn/70">
                  Replace the placeholder with a number you can defend. Unverified values block approval.
                </p>
              </div>
            </div>
            <div className="mt-1.5 flex items-center gap-1.5">
              <Input
                value={metric}
                onChange={(event) => setMetric(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') applyMetric();
                }}
                placeholder="e.g. 42"
                disabled={locked}
                className="h-7 flex-1 border-warn/30 bg-black/25 font-mono text-[11px] focus:border-warn/60 focus:ring-warn/15"
                aria-label="Verified metric value"
              />
              <Button size="xs" variant="success" onClick={applyMetric} disabled={locked} className="shrink-0">
                <Check className="size-3" />
                Apply
              </Button>
            </div>
          </div>
        ) : null}

        <button
          type="button"
          onClick={() => setRationaleOpen((value) => !value)}
          className="flex w-full items-center gap-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agent/50"
          aria-expanded={rationaleOpen}
        >
          <Sparkles className="size-3 shrink-0 text-agent-soft/70" />
          <span className="min-w-0 flex-1 truncate text-[9px] text-zinc-500">{diff.rationale}</span>
          <ChevronDown
            className={cn('size-3 shrink-0 text-zinc-600 transition-transform', rationaleOpen && 'rotate-180')}
          />
        </button>

        {rationaleOpen ? (
          <div className="animate-in rounded-md border border-line/60 bg-black/20 px-2 py-1.5">
            <p className="text-[9px] leading-relaxed text-zinc-400">{diff.rationale}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-1">
              {diff.matchedKeywords.length ? (
                diff.matchedKeywords.map((keyword) => (
                  <Badge key={keyword} tone="agent" className="py-0 text-[8px]">
                    {keyword}
                  </Badge>
                ))
              ) : (
                <span className="font-mono text-[8px] uppercase tracking-wider text-zinc-600">
                  no direct keyword match
                </span>
              )}
              <span className="ml-auto flex items-center gap-1 font-mono text-[8px] uppercase tracking-wider text-zinc-600">
                <CheckCheck className="size-2.5 text-match/60" />
                fact-grounded
              </span>
            </div>
          </div>
        ) : null}
      </div>

      <div className="flex items-center gap-1 border-t border-line/60 bg-black/15 px-2.5 py-1.5">
        <Button
          size="xs"
          variant={diff.status === 'accepted' ? 'success' : 'ghost'}
          onClick={accept}
          disabled={locked || diff.status === 'accepted'}
          className={cn(diff.status !== 'accepted' && 'text-match/85 hover:bg-match/10 hover:text-match')}
        >
          <Check className="size-3" />
          Accept
        </Button>
        <Button
          size="xs"
          variant={diff.status === 'rejected' ? 'danger' : 'ghost'}
          onClick={() => dispatch({ type: 'SET_DIFF_STATUS', id: diff.id, status: 'rejected' })}
          disabled={locked || diff.status === 'rejected'}
          className={cn(diff.status !== 'rejected' && 'hover:bg-danger/10 hover:text-danger')}
        >
          <X className="size-3" />
          Reject
        </Button>
        <Button
          size="xs"
          variant="ghost"
          onClick={() => {
            setDraft(currentText);
            setEditing(true);
          }}
          disabled={locked}
          className="hover:bg-agent/10 hover:text-agent-soft"
        >
          <Pencil className="size-3" />
          Edit
        </Button>
        <div className="ml-auto flex items-center gap-1">
          {locked ? (
            <Tooltip content="The server recorded a decision for this trace. Re-run the pipeline to make further changes.">
              <span className="flex items-center gap-1 pr-1 font-mono text-[8px] uppercase tracking-wider text-zinc-500">
                <Lock className="size-2.5" />
                review frozen
              </span>
            </Tooltip>
          ) : diff.status !== 'pending' ? (
            <Tooltip content="Reset to pending">
              <Button
                size="icon-sm"
                variant="ghost"
                onClick={() => dispatch({ type: 'SET_DIFF_STATUS', id: diff.id, status: 'pending' })}
                aria-label="Reset diff to pending"
              >
                <Undo2 className="size-3" />
              </Button>
            </Tooltip>
          ) : (
            <span className="flex items-center gap-1 pr-1 font-mono text-[8px] uppercase tracking-wider text-zinc-600">
              <RotateCcw className="size-2.5" />
              hitl
            </span>
          )}
        </div>
      </div>
    </article>
  );
}
