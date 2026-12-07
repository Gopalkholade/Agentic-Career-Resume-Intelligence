'use client';

import { useEffect, useState } from 'react';
import { ChevronDown, Database, Plus, ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Select, Textarea } from '@/components/ui/input';
import { useWorkspace } from '@/lib/store';
import type { CandidateFact } from '@/lib/types';
import { cn } from '@/lib/utils';

const SOURCE_OPTIONS = [
  { value: 'resume', label: 'Resume' },
  { value: 'github', label: 'GitHub' },
  { value: 'portfolio', label: 'Portfolio' },
  { value: 'certificate', label: 'Certificate' },
  { value: 'linkedin', label: 'LinkedIn' },
  { value: 'profile', label: 'Profile' },
  { value: 'manual', label: 'Manual' },
];

const KIND_OPTIONS = [
  { value: 'skill', label: 'Skill' },
  { value: 'employer', label: 'Employer' },
  { value: 'project', label: 'Project' },
  { value: 'education', label: 'Education' },
  { value: 'certification', label: 'Certification' },
  { value: 'summary', label: 'Summary' },
  { value: 'achievement', label: 'Achievement' },
  { value: 'other', label: 'Other' },
];

const EMPTY_DRAFT: CandidateFact = {
  fact_id: '',
  source: 'resume',
  kind: 'skill',
  text: '',
  url: '',
  verified: false,
  claimed: true,
};

function newFactId(): string {
  const suffix =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Date.now().toString(36);
  return `manual:${suffix}`;
}

export function CandidateFactEditor() {
  const { activeSession, updateInput, notify } = useWorkspace();
  const facts = activeSession.inputs.candidateFacts ?? [];
  const locked = activeSession.phase === 'approved' || activeSession.phase === 'rejected';
  const [expanded, setExpanded] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<CandidateFact>({ ...EMPTY_DRAFT });

  useEffect(() => {
    setExpanded(null);
    setAdding(false);
    setDraft({ ...EMPTY_DRAFT });
  }, [activeSession.id]);

  const verified = facts.filter((fact) => fact.verified).length;
  const claimedOnly = facts.filter((fact) => !fact.verified && fact.claimed).length;

  function patchFact(index: number, patch: Partial<CandidateFact>) {
    if (locked) return;
    updateInput({
      candidateFacts: facts.map((fact, current) =>
        current === index ? { ...fact, ...patch } : fact,
      ),
    });
  }

  function removeFact(index: number) {
    if (locked) return;
    const removed = facts[index];
    updateInput({ candidateFacts: facts.filter((_, current) => current !== index) });
    if (expanded !== null && expanded >= index) {
      setExpanded(expanded === index ? null : expanded - 1);
    }
    notify('info', 'Fact removed', removed?.fact_id ?? 'The structured fact was removed.');
  }

  function addFact() {
    if (locked) return;
    const text = draft.text.trim();
    if (!text) {
      notify('warning', 'Fact text required', 'Describe the evidence before adding it to the ledger.');
      return;
    }
    const fact: CandidateFact = {
      ...draft,
      fact_id: draft.fact_id.trim() || newFactId(),
      source: draft.source.trim() || 'manual',
      kind: draft.kind.trim() || 'other',
      text,
      url: draft.url?.trim() || null,
    };
    updateInput({ candidateFacts: [...facts, fact] });
    setDraft({ ...EMPTY_DRAFT });
    setAdding(false);
    notify(
      'success',
      'Fact added',
      `${fact.kind} evidence from ${fact.source} will be sent to the matcher.`,
    );
  }

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center gap-2">
          <Database className="size-3.5 text-zinc-400" />
          <CardTitle>Candidate facts</CardTitle>
        </div>
        <Badge tone={facts.length ? 'match' : 'outline'}>
          {facts.length ? `${facts.length} structured` : 'optional'}
        </Badge>
      </CardHeader>
      <CardContent className="space-y-2 pt-1">
        <p className="text-[9px] leading-relaxed text-zinc-500">
          Add defensible facts the resume text may not make explicit. They are sent as{' '}
          <span className="font-mono text-zinc-400">candidate_facts</span> and merged with
          resume-derived facts by the backend.
        </p>

        {facts.length ? (
          <div className="flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-wider text-zinc-500">
            <span className="flex items-center gap-1 text-match/85">
              <ShieldCheck className="size-2.5" />
              {verified} verified
            </span>
            <span className="text-zinc-700">·</span>
            <span className="flex items-center gap-1 text-warn/85">
              <ShieldAlert className="size-2.5" />
              {claimedOnly} claimed only
            </span>
          </div>
        ) : null}

        {facts.length ? (
          <div className="space-y-1.5">
            {facts.map((fact, index) => {
              const open = expanded === index;
              return (
                <div
                  key={`${fact.fact_id}-${index}`}
                  className="rounded-lg border border-line/70 bg-black/20"
                >
                  <div className="flex items-start gap-1.5 p-2">
                    <button
                      type="button"
                      onClick={() => setExpanded(open ? null : index)}
                      className="min-w-0 flex-1 text-left"
                      aria-expanded={open}
                    >
                      <div className="flex flex-wrap items-center gap-1">
                        <Badge
                          tone={fact.verified ? 'match' : fact.claimed ? 'warn' : 'outline'}
                          className="py-0 text-[8px]"
                        >
                          {fact.verified ? (
                            <ShieldCheck className="size-2.5" />
                          ) : (
                            <ShieldAlert className="size-2.5" />
                          )}
                          {fact.verified ? 'verified' : fact.claimed ? 'claimed only' : 'unlabeled'}
                        </Badge>
                        <span className="font-mono text-[8px] uppercase tracking-wider text-zinc-500">
                          {fact.kind}
                        </span>
                        <span className="font-mono text-[8px] text-zinc-600">{fact.source}</span>
                        <ChevronDown
                          className={cn(
                            'ml-auto size-3 shrink-0 text-zinc-600 transition-transform',
                            open && 'rotate-180',
                          )}
                        />
                      </div>
                      <p className="mt-1 line-clamp-2 text-[10px] leading-relaxed text-zinc-300">
                        {fact.text}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => removeFact(index)}
                      className="rounded p-1 text-zinc-600 transition hover:bg-danger/10 hover:text-danger"
                      aria-label={`Remove ${fact.fact_id}`}
                    >
                      <Trash2 className="size-3" />
                    </button>
                  </div>

                  {open ? (
                    <div className="space-y-1.5 border-t border-line/60 p-2">
                      <Textarea
                        value={fact.text}
                        onChange={(event) => patchFact(index, { text: event.target.value })}
                        className="min-h-[62px] text-[10px] leading-relaxed"
                        aria-label="Fact evidence text"
                      />
                      <div className="grid grid-cols-2 gap-1.5">
                        <Select
                          value={fact.source}
                          onChange={(event) => patchFact(index, { source: event.target.value })}
                          options={SOURCE_OPTIONS}
                          className="h-7 text-[10px]"
                          aria-label="Fact source"
                        />
                        <Select
                          value={fact.kind}
                          onChange={(event) => patchFact(index, { kind: event.target.value })}
                          options={KIND_OPTIONS}
                          className="h-7 text-[10px]"
                          aria-label="Fact kind"
                        />
                      </div>
                      <Input
                        type="url"
                        value={fact.url ?? ''}
                        onChange={(event) => patchFact(index, { url: event.target.value })}
                        placeholder="Evidence URL (optional)"
                        className="h-7 text-[10px]"
                        aria-label="Fact evidence URL"
                      />
                      <div className="flex items-center gap-3">
                        <label className="flex cursor-pointer items-center gap-1 text-[9px] text-zinc-400">
                          <input
                            type="checkbox"
                            checked={fact.verified}
                            onChange={(event) =>
                              patchFact(index, {
                                verified: event.target.checked,
                                claimed: event.target.checked ? true : fact.claimed,
                              })
                            }
                            className="size-3 accent-emerald-500"
                          />
                          verified
                        </label>
                        <label className="flex cursor-pointer items-center gap-1 text-[9px] text-zinc-400">
                          <input
                            type="checkbox"
                            checked={fact.claimed}
                            onChange={(event) =>
                              patchFact(index, {
                                claimed: event.target.checked,
                                verified: event.target.checked ? fact.verified : false,
                              })
                            }
                            className="size-3 accent-amber-500"
                          />
                          claimed
                        </label>
                        <span className="ml-auto min-w-0 max-w-[55%] truncate font-mono text-[8px] text-zinc-600">
                          {fact.fact_id}
                        </span>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : (
          <p className="rounded-md border border-line/60 bg-black/20 px-2 py-2 text-[9px] leading-relaxed text-zinc-600">
            No structured facts yet. Resume text is still parsed automatically on the server.
          </p>
        )}

        {adding ? (
          <div className="space-y-1.5 rounded-lg border border-agent/25 bg-agent/[0.04] p-2">
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="size-3 text-agent-soft" />
              <p className="font-mono text-[8px] uppercase tracking-wider text-agent-soft">
                New fact
              </p>
            </div>
            <Textarea
              value={draft.text}
              onChange={(event) => setDraft({ ...draft, text: event.target.value })}
              placeholder="e.g. Led a 6-person ML platform team through a production migration."
              className="min-h-[62px] text-[10px] leading-relaxed"
              aria-label="New fact evidence text"
            />
            <div className="grid grid-cols-2 gap-1.5">
              <Select
                value={draft.source}
                onChange={(event) => setDraft({ ...draft, source: event.target.value })}
                options={SOURCE_OPTIONS}
                className="h-7 text-[10px]"
                aria-label="New fact source"
              />
              <Select
                value={draft.kind}
                onChange={(event) => setDraft({ ...draft, kind: event.target.value })}
                options={KIND_OPTIONS}
                className="h-7 text-[10px]"
                aria-label="New fact kind"
              />
            </div>
            <Input
              type="url"
              value={draft.url ?? ''}
              onChange={(event) => setDraft({ ...draft, url: event.target.value })}
              placeholder="Evidence URL (optional)"
              className="h-7 text-[10px]"
              aria-label="New fact evidence URL"
            />
            <div className="flex items-center gap-3">
              <label className="flex cursor-pointer items-center gap-1 text-[9px] text-zinc-400">
                <input
                  type="checkbox"
                  checked={draft.verified}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      verified: event.target.checked,
                      claimed: event.target.checked ? true : draft.claimed,
                    })
                  }
                  className="size-3 accent-emerald-500"
                />
                verified
              </label>
              <label className="flex cursor-pointer items-center gap-1 text-[9px] text-zinc-400">
                <input
                  type="checkbox"
                  checked={draft.claimed}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      claimed: event.target.checked,
                      verified: event.target.checked ? draft.verified : false,
                    })
                  }
                  className="size-3 accent-amber-500"
                />
                claimed
              </label>
              <div className="ml-auto flex items-center gap-1">
                <Button size="xs" variant="ghost" onClick={() => setAdding(false)}>
                  Cancel
                </Button>
                <Button
                  size="xs"
                  variant="primary"
                  onClick={addFact}
                  disabled={locked || !draft.text.trim()}
                >
                  <Plus className="size-3" />
                  Add
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <Button
            size="xs"
            variant="outline"
            className="w-full"
            disabled={locked}
            onClick={() => {
              setAdding(true);
              setExpanded(null);
            }}
          >
            <Plus className="size-3" />
            Add candidate fact
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
