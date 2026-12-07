'use client';

import { BrainCircuit, ChevronDown, History, Plus, Trash2, Wifi, WifiOff } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dropdown,
  DropdownItem,
  DropdownLabel,
  DropdownSeparator,
} from '@/components/ui/dropdown';
import { Tooltip } from '@/components/ui/tooltip';
import { useWorkspace } from '@/lib/store';
import type { Session } from '@/lib/types';
import { cn, computeLiveAtsScore } from '@/lib/utils';
import { ExportMenu } from './ExportMenu';
import { useAnimatedNumber } from './useAnimatedNumber';

function statusTone(session: Session): { dot: string; label: string } {
  switch (session.phase) {
    case 'analyzing':
      return { dot: 'bg-agent', label: 'Running' };
    case 'approved':
      return { dot: 'bg-match', label: 'Approved' };
    case 'rejected':
      return { dot: 'bg-danger', label: 'Rejected' };
    case 'review':
      return { dot: 'bg-warn', label: 'In review' };
    case 'error':
      return { dot: 'bg-danger', label: 'Error' };
    default:
      return { dot: 'bg-zinc-600', label: 'Draft' };
  }
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

export function HeaderBar() {
  const {
    state,
    activeSession,
    selectSession,
    createSession,
    deleteSession,
    backendOnline,
  } = useWorkspace();
  const live = computeLiveAtsScore(activeSession);
  const animatedLive = useAnimatedNumber(live);
  const baseline = activeSession.baselineAtsScore;
  const delta = live - baseline;
  const sessionStatus = statusTone(activeSession);

  return (
    <header className="relative z-40 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line bg-canvas/85 px-2.5 backdrop-blur-xl sm:px-3.5">
      <div className="flex min-w-0 items-center gap-2.5 sm:gap-3.5">
        <div className="flex items-center gap-2.5">
          <div className="relative grid size-8 place-items-center rounded-lg bg-gradient-to-br from-indigo-500 via-indigo-600 to-violet-700 shadow-[0_8px_24px_-8px_rgba(99,102,241,0.9)]">
            <BrainCircuit className="size-4.5 text-white" aria-hidden />
            <span className="absolute -right-0.5 -top-0.5 size-1.5 rounded-full bg-match ring-2 ring-canvas" />
          </div>
          <div className="hidden leading-none xl:block">
            <p className="text-[12px] font-semibold tracking-tight text-foreground">Agentic Resume</p>
            <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.18em] text-zinc-500">
              Intelligence Workbench
            </p>
          </div>
        </div>

        <div className="hidden h-6 w-px bg-line sm:block" />

        <Dropdown
          className="min-w-0"
          panelClassName="w-[340px]"
          trigger={({ toggle, open }) => (
            <button
              type="button"
              onClick={toggle}
              aria-expanded={open}
              aria-haspopup="menu"
              className={cn(
                'group flex min-w-0 items-center gap-2 rounded-lg border border-transparent px-1.5 py-1 text-left transition-colors hover:border-line hover:bg-white/[0.03]',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agent/70',
              )}
            >
              <span className={cn('size-1.5 shrink-0 rounded-full', sessionStatus.dot)} />
              <span className="min-w-0">
                <span className="flex items-center gap-1.5">
                  <span className="truncate text-xs font-medium text-foreground">
                    {activeSession.company} · {activeSession.role}
                  </span>
                  {activeSession.isDemo ? (
                    <Badge tone="agent" className="hidden shrink-0 py-0 text-[8px] sm:inline-flex">
                      sample
                    </Badge>
                  ) : null}
                </span>
                <span className="mt-0.5 hidden font-mono text-[9px] uppercase tracking-[0.12em] text-zinc-500 sm:block">
                  {sessionStatus.label} · {activeSession.traceId ? `trace ${activeSession.traceId.slice(0, 8)}` : 'no trace yet'}
                </span>
              </span>
              <ChevronDown className="size-3.5 shrink-0 text-zinc-500 transition-transform group-aria-expanded:rotate-180" />
            </button>
          )}
        >
          {({ close }) => (
            <>
              <DropdownLabel>Session history</DropdownLabel>
              <div className="max-h-72 overflow-y-auto">
                {state.sessions.map((session) => {
                  const tone = statusTone(session);
                  const score = computeLiveAtsScore(session);
                  return (
                    <div
                      key={session.id}
                      className={cn(
                        'group flex items-center gap-2 rounded-lg px-2 py-1.5 transition-colors',
                        session.id === activeSession.id ? 'bg-white/[0.055]' : 'hover:bg-white/[0.04]',
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          selectSession(session.id);
                          close();
                        }}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agent/60"
                      >
                        <span className={cn('size-1.5 shrink-0 rounded-full', tone.dot)} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[11px] font-medium text-zinc-100">
                            {session.company} · {session.role}
                          </span>
                          <span className="mt-0.5 flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-wider text-zinc-500">
                            {tone.label} · {score}% ATS · {formatDate(session.createdAt)}
                            {session.isDemo ? ' · sample' : ''}
                          </span>
                        </span>
                      </button>
                      {state.sessions.length > 1 ? (
                        <button
                          type="button"
                          aria-label={`Delete ${session.company} session`}
                          onClick={() => deleteSession(session.id)}
                          className="rounded p-1 text-zinc-600 opacity-0 transition hover:bg-danger/10 hover:text-danger focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/60 group-hover:opacity-100"
                        >
                          <Trash2 className="size-3" />
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
              <DropdownSeparator />
              <DropdownItem
                icon={<Plus className="size-3.5" />}
                label="New tailoring session"
                hint="Start from a blank resume + JD"
                onSelect={() => {
                  createSession();
                  close();
                }}
              />
              <DropdownItem
                icon={<History className="size-3.5" />}
                label={backendOnline ? 'Sessions synced' : 'Sessions cached locally'}
                hint={
                  backendOnline
                    ? 'localStorage cache + durable backend storage'
                    : 'Saved in this browser; syncs when the backend reconnects'
                }
                onSelect={() => {
                  close();
                }}
                disabled
              />
            </>
          )}
        </Dropdown>
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
        <Tooltip
          side="bottom"
          content={
            backendOnline === null
              ? 'Checking FastAPI /health…'
              : backendOnline
                ? 'FastAPI backend reachable through the Next.js proxy (/health).'
                : 'Backend offline. Start it with: python -m agent.api.app'
          }
        >
          <span
            className={cn(
              'hidden items-center gap-1.5 rounded-full border px-2 py-1 font-mono text-[9px] uppercase tracking-[0.1em] md:inline-flex',
              backendOnline === false
                ? 'border-danger/30 bg-danger/10 text-danger'
                : backendOnline
                  ? 'border-match/25 bg-match/10 text-match'
                  : 'border-line bg-white/[0.03] text-zinc-500',
            )}
          >
            {backendOnline === false ? <WifiOff className="size-3" /> : <Wifi className="size-3" />}
            {backendOnline === null ? 'checking' : backendOnline ? 'API live' : 'API offline'}
          </span>
        </Tooltip>

        {activeSession.langfuseConfigured ? (
          <Badge tone="match" className="hidden min-[1500px]:inline-flex">
            langfuse
          </Badge>
        ) : null}

        <Tooltip
          side="bottom"
          content="Baseline comes from the backend matcher. The projected score is a UI estimate from accepted keyword coverage, not a measured ATS result."
        >
          <div className="flex items-center gap-2 rounded-lg border border-line bg-black/30 px-2.5 py-1.5 shadow-inner">
            <span className="font-mono text-[9px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
              <span className="hidden sm:inline">Projected ATS</span>
              <span className="sm:hidden">Est.</span>
            </span>
            <span className="font-mono text-[11px] tabular-nums text-zinc-500">
              {baseline || '—'}
              {baseline ? '%' : ''}
            </span>
            <span className="text-[10px] text-zinc-600" aria-hidden>
              →
            </span>
            <span
              className={cn(
                'font-mono text-sm font-semibold tabular-nums',
                delta > 0 ? 'text-match' : delta < 0 ? 'text-danger' : 'text-zinc-200',
              )}
            >
              {animatedLive}%
            </span>
            <span
              className={cn(
                'rounded border px-1 py-0.5 font-mono text-[9px] tabular-nums',
                delta > 0
                  ? 'border-match/25 bg-match/10 text-match'
                  : delta < 0
                    ? 'border-danger/25 bg-danger/10 text-danger'
                    : 'border-line bg-white/[0.04] text-zinc-500',
              )}
            >
              {delta > 0 ? `+${delta}` : delta}
            </span>
          </div>
        </Tooltip>

        <ExportMenu />
      </div>
    </header>
  );
}
