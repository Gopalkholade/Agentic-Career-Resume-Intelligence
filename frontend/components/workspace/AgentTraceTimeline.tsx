'use client';

import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  CircleDashed,
  Loader2,
  Radio,
  Timer,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { useWorkspace } from '@/lib/store';
import type { AgentStep } from '@/lib/types';
import { cn, formatDuration } from '@/lib/utils';

function StepIcon({ status }: { status: AgentStep['status'] }) {
  switch (status) {
    case 'completed':
      return <CheckCircle2 className="size-3.5 text-match" />;
    case 'running':
      return <Loader2 className="size-3.5 animate-spin text-agent-soft" />;
    case 'error':
      return <XCircle className="size-3.5 text-danger" />;
    default:
      return <CircleDashed className="size-3.5 text-zinc-600" />;
  }
}

function statusLabel(step: AgentStep): string {
  if (step.status === 'running') return 'running';
  if (step.status === 'completed') return 'complete';
  if (step.status === 'error') return 'error';
  return 'queued';
}

export function AgentTraceTimeline() {
  const { activeSession } = useWorkspace();
  const [openStep, setOpenStep] = useState<string | null>(activeSession.agentSteps[0]?.id ?? null);
  const [showTrace, setShowTrace] = useState(false);

  const steps = activeSession.agentSteps;
  const completed = steps.filter((step) => step.status === 'completed').length;
  const running = steps.find((step) => step.status === 'running');
  const total = steps.reduce((sum, step) => sum + (step.durationMs ?? 0), 0);

  useEffect(() => {
    if (running) setOpenStep(running.id);
  }, [running?.id]);

  return (
    <section className="overflow-hidden rounded-xl border border-line bg-panel/70">
      <div className="flex items-center gap-2 border-b border-line/70 px-3.5 py-2.5">
        <Radio
          className={cn(
            'size-3.5',
            activeSession.phase === 'analyzing' ? 'animate-pulse text-agent-soft' : 'text-zinc-500',
          )}
        />
        <div className="min-w-0 flex-1">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-300">
            Multi-agent execution
          </h2>
          <p className="mt-0.5 font-mono text-[9px] uppercase tracking-[0.1em] text-zinc-600">
            JD deconstructor → gap mapper → STAR rewrite → ATS auditor
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {activeSession.elapsedMs ? (
            <Badge tone="outline" className="gap-1">
              <Timer className="size-2.5" />
              {formatDuration(activeSession.elapsedMs)}
            </Badge>
          ) : null}
          <Badge
            tone={
              activeSession.phase === 'error'
                ? 'danger'
                : activeSession.phase === 'analyzing'
                  ? 'agent'
                  : completed === 4
                    ? 'match'
                    : 'outline'
            }
            dot
          >
            {activeSession.phase === 'analyzing' ? 'live' : `${completed}/4`}
          </Badge>
        </div>
      </div>

      {activeSession.phase === 'analyzing' ? (
        <div className="h-0.5 w-full overflow-hidden bg-zinc-900">
          <div className="shimmer h-full w-full" />
        </div>
      ) : null}

      <div className="px-3 py-2.5">
        {steps.map((step, index) => {
          const open = openStep === step.id;
          return (
            <div key={step.id} className="relative flex gap-2.5">
              <div className="relative flex w-4 shrink-0 flex-col items-center">
                <span className="relative z-10 mt-1.5 grid size-4 place-items-center rounded-full bg-panel">
                  <StepIcon status={step.status} />
                </span>
                {index < steps.length - 1 ? (
                  <span
                    className={cn(
                      'absolute top-5 h-[calc(100%-12px)] w-px',
                      step.status === 'completed' ? 'bg-match/35' : 'bg-line',
                    )}
                  />
                ) : null}
              </div>

              <div className="min-w-0 flex-1 pb-2.5">
                <button
                  type="button"
                  onClick={() => setOpenStep(open ? null : step.id)}
                  aria-expanded={open}
                  className="group flex w-full items-center gap-2 rounded-md py-0.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agent/60"
                >
                  <span
                    className={cn(
                      'min-w-0 flex-1 truncate text-[11px] font-medium',
                      step.status === 'queued' ? 'text-zinc-500' : 'text-zinc-200',
                    )}
                  >
                    <span className="font-mono text-[9px] text-zinc-600">{index + 1}.</span>{' '}
                    {step.label}
                  </span>
                  <span
                    className={cn(
                      'hidden shrink-0 font-mono text-[8px] uppercase tracking-wider sm:inline',
                      step.status === 'running'
                        ? 'text-agent-soft'
                        : step.status === 'completed'
                          ? 'text-match/80'
                          : step.status === 'error'
                            ? 'text-danger/80'
                            : 'text-zinc-600',
                    )}
                  >
                    {statusLabel(step)}
                  </span>
                  {step.durationMs ? (
                    <span className="shrink-0 font-mono text-[9px] tabular-nums text-zinc-600">
                      {formatDuration(step.durationMs)}
                    </span>
                  ) : null}
                  <ChevronDown
                    className={cn(
                      'size-3 shrink-0 text-zinc-600 transition-transform',
                      open && 'rotate-180',
                    )}
                  />
                </button>

                <div
                  className={cn(
                    'grid transition-[grid-template-rows] duration-200',
                    open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
                  )}
                >
                  <div className="overflow-hidden">
                    <div className="ml-0.5 mt-1 border-l border-line/60 pl-2.5">
                      <p className="text-[10px] leading-relaxed text-zinc-400">
                        {step.summary ?? 'Awaiting execution.'}
                      </p>
                      <div className="mt-1 flex items-center gap-2 font-mono text-[8px] uppercase tracking-wider text-zinc-600">
                        <span>{step.agentName}</span>
                        <span className="size-0.5 rounded-full bg-zinc-700" />
                        <span>{step.status}</span>
                        {step.status === 'running' ? (
                          <span className="text-agent-soft">· live stream</span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="border-t border-line/60 px-3.5 py-1.5">
        <button
          type="button"
          onClick={() => setShowTrace((value) => !value)}
          className="flex w-full items-center gap-2 text-left font-mono text-[8px] uppercase tracking-wider text-zinc-600 transition hover:text-zinc-400"
        >
          <span className="flex-1">
            trace · {activeSession.traceId ? activeSession.traceId.slice(0, 12) : 'local sample'}
            {activeSession.langfuseConfigured ? ' · langfuse' : ' · no-op tracer'}
          </span>
          <span>{activeSession.traceEvents.length} events</span>
          <ChevronDown className={cn('size-3 transition-transform', showTrace && 'rotate-180')} />
        </button>
        {showTrace ? (
          <ol className="mt-1 max-h-24 space-y-0.5 overflow-y-auto pb-1 font-mono text-[8px] leading-relaxed text-zinc-600">
            {activeSession.traceEvents.length ? (
              activeSession.traceEvents.map((event, index) => (
                <li key={`${event.event}-${index}`} className="truncate">
                  <span className="text-zinc-500">{String(index + 1).padStart(2, '0')}</span>{' '}
                  {event.event}
                  {'job_source' in event ? ` · ${String(event.job_source)}` : ''}
                </li>
              ))
            ) : (
              <li>No trace events recorded yet.</li>
            )}
          </ol>
        ) : null}
      </div>
    </section>
  );
}
