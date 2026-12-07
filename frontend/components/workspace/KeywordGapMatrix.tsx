'use client';

import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Brush,
  Check,
  CircleDot,
  Crown,
  Filter,
  Target,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Segmented } from '@/components/ui/segmented';
import { useWorkspace } from '@/lib/store';
import type { BackendEvidence, KeywordGap } from '@/lib/types';
import { cn } from '@/lib/utils';

type GapFilter = 'all' | 'missing' | 'partial' | 'matched';

const statusStyle: Record<KeywordGap['status'], string> = {
  matched: 'border-match/30 bg-match/10 text-match hover:bg-match/15',
  partial: 'border-warn/30 bg-warn/10 text-warn hover:bg-warn/15',
  missing: 'border-danger/30 bg-danger/10 text-danger hover:bg-danger/15',
};

const statusIcon: Record<KeywordGap['status'], typeof Check> = {
  matched: Check,
  partial: CircleDot,
  missing: X,
};

const categoryLabel: Record<KeywordGap['category'], string> = {
  hard_skill: 'hard skill',
  domain: 'domain',
  leadership: 'leadership',
  tool: 'tool',
};

export function KeywordGapMatrix() {
  const { activeSession, setActiveGap } = useWorkspace();
  const [filter, setFilter] = useState<GapFilter>('all');
  const gaps = activeSession.keywordGaps;
  const activeGap = activeSession.activeGap;

  const counts = useMemo(
    () => ({
      all: gaps.length,
      matched: gaps.filter((gap) => gap.status === 'matched').length,
      partial: gaps.filter((gap) => gap.status === 'partial').length,
      missing: gaps.filter((gap) => gap.status === 'missing').length,
    }),
    [gaps],
  );

  const visible = filter === 'all' ? gaps : gaps.filter((gap) => gap.status === filter);
  const selected = gaps.find((gap) => gap.keyword === activeGap) ?? null;
  const suggestedDiffs = selected
    ? activeSession.diffs.filter((diff) =>
        `${diff.proposedText} ${diff.editedText ?? ''}`.toLowerCase().includes(selected.keyword.toLowerCase()),
      )
    : [];
  const evidence = activeSession.match?.evidence ?? [];
  const evidenceMatches = (item: BackendEvidence) =>
    selected
      ? `${item.snippet} ${item.source} ${item.fact_id}`
          .toLowerCase()
          .includes(selected.keyword.toLowerCase())
      : true;
  const shownEvidence = evidence.filter(evidenceMatches).slice(0, 4);

  function select(gap: KeywordGap) {
    setActiveGap(activeGap === gap.keyword ? null : gap.keyword);
  }

  return (
    <section className="rounded-xl border border-line bg-panel/70">
      <div className="flex items-center gap-2 border-b border-line/70 px-3.5 py-2.5">
        <Target className="size-3.5 text-zinc-400" />
        <div className="min-w-0 flex-1">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-300">
            Keyword gap matrix
          </h2>
          <p className="mt-0.5 font-mono text-[9px] uppercase tracking-[0.1em] text-zinc-600">
            matched → partial → missing · click to locate insertion points
          </p>
        </div>
        <div className="flex items-center gap-1">
          <Badge tone="match">{counts.matched}</Badge>
          <Badge tone="warn">{counts.partial}</Badge>
          <Badge tone="danger">{counts.missing}</Badge>
        </div>
      </div>

      <div className="px-3.5 py-2.5">
        {gaps.length ? (
          <>
            <div className="mb-2 flex items-center gap-2">
              <Segmented<GapFilter>
                value={filter}
                onValueChange={setFilter}
                size="sm"
                ariaLabel="Filter keyword gaps"
                options={[
                  { value: 'all', label: `All ${counts.all}` },
                  { value: 'missing', label: `Missing ${counts.missing}` },
                  { value: 'partial', label: `Partial ${counts.partial}` },
                  { value: 'matched', label: `Matched ${counts.matched}` },
                ]}
              />
              <span className="ml-auto hidden items-center gap-1 font-mono text-[8px] uppercase tracking-wider text-zinc-600 sm:flex">
                <Filter className="size-2.5" />
                {visible.length} shown
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {visible.map((gap) => {
                const Icon = statusIcon[gap.status];
                const active = activeGap === gap.keyword;
                return (
                  <button
                    key={`${gap.keyword}-${gap.status}`}
                    type="button"
                    onClick={() => select(gap)}
                    aria-pressed={active}
                    title={`${categoryLabel[gap.category]} · ${gap.importance}`}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-md border px-1.5 py-1 text-[10px] font-medium transition-all',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agent/70 focus-visible:ring-offset-1 focus-visible:ring-offset-panel',
                      statusStyle[gap.status],
                      active && 'ring-1 ring-current ring-offset-1 ring-offset-panel',
                    )}
                  >
                    <Icon className="size-2.5 shrink-0" />
                    <span className="max-w-40 truncate">{gap.keyword}</span>
                    {gap.importance === 'required' ? (
                      <span className="size-1 rounded-full bg-current opacity-70" aria-label="required" />
                    ) : null}
                  </button>
                );
              })}
              {!visible.length ? (
                <p className="py-1 text-[10px] text-zinc-500">No keywords in this bucket.</p>
              ) : null}
            </div>

            {selected ? (
              <div className="animate-in mt-2.5 rounded-lg border border-line bg-black/20 p-2.5">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-zinc-100">{selected.keyword}</span>
                      <Badge tone={selected.status === 'missing' ? 'danger' : selected.status === 'partial' ? 'warn' : 'match'}>
                        {selected.status}
                      </Badge>
                      <Badge tone="outline">{categoryLabel[selected.category]}</Badge>
                      <Badge tone={selected.importance === 'required' ? 'agent' : 'neutral'}>
                        {selected.importance === 'required' ? (
                          <Crown className="size-2.5" />
                        ) : (
                          <Brush className="size-2.5" />
                        )}
                        {selected.importance}
                      </Badge>
                    </div>
                    <p className="mt-1.5 text-[10px] leading-relaxed text-zinc-400">
                      {selected.status === 'matched'
                        ? 'Already grounded in accepted resume text. No insertion needed.'
                        : selected.status === 'partial'
                          ? 'Adjacent evidence exists. Strengthen the bullet with the exact JD phrasing only if it remains true.'
                          : 'No grounded evidence in the master resume. The generator must not invent it; add evidence first.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveGap(null)}
                    className="rounded p-1 text-zinc-500 transition hover:text-foreground"
                    aria-label="Clear selected keyword"
                  >
                    <X className="size-3" />
                  </button>
                </div>

                {suggestedDiffs.length ? (
                  <div className="mt-2 border-t border-line/60 pt-2">
                    <p className="font-mono text-[8px] uppercase tracking-wider text-zinc-600">
                      Suggested insertion points
                    </p>
                    <div className="mt-1 space-y-1">
                      {suggestedDiffs.slice(0, 3).map((diff) => (
                        <button
                          key={diff.id}
                          type="button"
                          onClick={() => {
                            document
                              .getElementById(`diff-${diff.id}`)
                              ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                          }}
                          className="flex w-full items-center gap-1.5 rounded border border-transparent px-1 py-1 text-left text-[10px] text-zinc-300 transition hover:border-line hover:bg-white/[0.03]"
                        >
                          <ArrowRight className="size-2.5 shrink-0 text-agent-soft" />
                          <span className="min-w-0 flex-1 truncate">{diff.entityTitle}</span>
                          <span className="shrink-0 font-mono text-[8px] uppercase tracking-wider text-zinc-600">
                            {diff.section}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : selected.status !== 'matched' ? (
                  <p className="mt-2 flex items-start gap-1.5 border-t border-line/60 pt-2 text-[9px] leading-snug text-warn/80">
                    <AlertTriangle className="mt-0.5 size-3 shrink-0" />
                    No grounded insertion point. Do not add this keyword without verified evidence.
                  </p>
                ) : null}
              </div>
            ) : (
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[8px] uppercase tracking-wider text-zinc-600">
                <span className="flex items-center gap-1">
                  <span className="size-1.5 rounded-full bg-match" /> matched
                </span>
                <span className="flex items-center gap-1">
                  <span className="size-1.5 rounded-full bg-warn" /> partial
                </span>
                <span className="flex items-center gap-1">
                  <span className="size-1.5 rounded-full bg-danger" /> missing
                </span>
                <span className="ml-auto normal-case tracking-normal text-zinc-600">
                  dot = required
                </span>
              </div>
            )}

            {evidence.length ? (
              <div className="mt-2.5 rounded-lg border border-line bg-black/20 p-2.5">
                <div className="flex items-center gap-1.5">
                  <Check className="size-3 shrink-0 text-match/80" />
                  <p className="font-mono text-[8px] uppercase tracking-wider text-zinc-500">
                    Matcher evidence
                  </p>
                  <Badge tone="match" className="ml-auto">
                    {shownEvidence.length}/{evidence.length}
                  </Badge>
                </div>
                <p className="mt-1 text-[9px] leading-snug text-zinc-600">
                  {selected
                    ? `Retrieved facts whose source text contains "${selected.keyword}".`
                    : 'Retrieved fact snippets from the backend hybrid matcher.'}
                </p>
                {shownEvidence.length ? (
                  <ul className="mt-1.5 space-y-1.5">
                    {shownEvidence.map((item, index) => (
                      <li
                        key={`${item.fact_id}-${index}`}
                        className="rounded border border-line/60 bg-panel/40 px-2 py-1.5"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="shrink-0 rounded bg-match/10 px-1 py-0.5 font-mono text-[7px] uppercase tracking-wider text-match/90">
                            {item.source || 'fact'}
                          </span>
                          <span className="min-w-0 truncate font-mono text-[8px] text-zinc-600">
                            {item.fact_id}
                          </span>
                          <span className="ml-auto shrink-0 font-mono text-[8px] tabular-nums text-zinc-500">
                            {item.score.toFixed(2)}
                          </span>
                        </div>
                        <p className="mt-1 text-[10px] leading-relaxed text-zinc-300">{item.snippet}</p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1.5 text-[9px] leading-snug text-zinc-500">
                    No retrieved snippet contains this exact keyword — treat the status as the backend&apos;s
                    semantic judgment, not a literal text match.
                  </p>
                )}
              </div>
            ) : null}
          </>
        ) : (
          <div className="flex items-center gap-2 rounded-lg border border-dashed border-line bg-black/15 px-3 py-4">
            <Target className="size-4 text-zinc-600" />
            <div>
              <p className="text-[11px] font-medium text-zinc-400">No keyword matrix yet</p>
              <p className="mt-0.5 text-[10px] text-zinc-600">
                Run the pipeline to map required and preferred JD skills to grounded evidence.
              </p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
