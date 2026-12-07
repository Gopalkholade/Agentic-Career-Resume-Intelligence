'use client';

import {
  AlertTriangle,
  Award,
  Building2,
  Check,
  ChevronRight,
  Circle,
  Clock3,
  FileText,
  FolderOpen,
  GraduationCap,
  History,
  Link2,
  Loader2,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Square,
  UploadCloud,
  Wand2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FieldLabel, Input, Select, Textarea } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { Separator } from '@/components/ui/separator';
import { Tooltip } from '@/components/ui/tooltip';
import { useWorkspace } from '@/lib/store';
import { JOB_DESCRIPTION } from '@/lib/demo';
import type { JobInputMode, OptimizationMode, SeniorityOption } from '@/lib/types';
import {
  cn,
  formatClock,
  parseResumeSections,
  sectionKind,
} from '@/lib/utils';
import { CandidateFactEditor } from './CandidateFactEditor';

function computeStats(text: string) {
  const sections = parseResumeSections(text);
  const experience = sections.find((section) => sectionKind(section.heading) === 'experience');
  const skills = sections.find((section) => sectionKind(section.heading) === 'skills');
  const projects = sections.find((section) => sectionKind(section.heading) === 'projects');
  const skillCount = skills
    ? new Set(
        skills.bullets
          .join(', ')
          .split(/[,·•;|]/)
          .map((value) => value.trim().toLowerCase())
          .filter(Boolean),
      ).size
    : 0;
  return {
    sections: sections.length,
    roles: experience?.bullets.length ?? 0,
    skills: skillCount,
    projects: projects?.bullets.length ?? 0,
    words: text.trim() ? text.trim().split(/\s+/).length : 0,
  };
}

export function ContextSidebar() {
  const {
    state,
    activeSession,
    updateInput,
    analyze,
    stop,
    isAnalyzing,
    notify,
    selectSession,
    createSession,
  } = useWorkspace();

  const [sourceTab, setSourceTab] = useState<'upload' | 'paste'>('upload');
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const fileRef = useRef<HTMLInputElement>(null);
  const inputs = activeSession.inputs;
  const inputsLocked = activeSession.phase === 'approved' || activeSession.phase === 'rejected';
  const stats = useMemo(() => computeStats(inputs.resumeText), [inputs.resumeText]);

  const elapsed = activeSession.startedAt ? Math.max(0, now - activeSession.startedAt) : 0;
  const runningStep = activeSession.agentSteps.find((step) => step.status === 'running');
  const completedSteps = activeSession.agentSteps.filter((step) => step.status === 'completed').length;

  const tick = useCallback(() => setNow(Date.now()), []);
  useEffect(() => {
    if (!isAnalyzing) return;
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
  }, [isAnalyzing, tick]);

  const canRun =
    inputs.resumeText.trim().length > 0 &&
    (inputs.jobInputMode === 'paste'
      ? inputs.jobDescription.trim().length > 0
      : inputs.jobUrl.trim().length > 0);

  async function handleFile(file: File) {
    setUploading(true);
    setUploadError(null);
    try {
      const form = new FormData();
      form.append('file', file);
      const response = await fetch('/api/extract', { method: 'POST', body: form });
      const payload = (await response.json()) as { detail?: string; text?: string; fileName?: string };
      if (!response.ok || !payload.text) {
        throw new Error(payload.detail || 'Text extraction failed.');
      }
      updateInput({ resumeText: payload.text, resumeFileName: payload.fileName ?? file.name });
      setSourceTab('paste');
      notify(
        'success',
        'Resume parsed',
        `${payload.text.split(/\s+/).length.toLocaleString()} words extracted from ${payload.fileName ?? file.name}.`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setUploadError(message);
      notify('error', 'Upload failed', message);
    } finally {
      setUploading(false);
    }
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragActive(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between border-b border-line/80 px-3.5 py-2.5">
        <div>
          <p className="font-mono text-[9px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
            Ground truth
          </p>
          <h1 className="mt-0.5 text-[13px] font-semibold tracking-tight text-foreground">
            Context & Inputs
          </h1>
        </div>
        <Badge tone="outline" className="gap-1">
          <span className="size-1.5 rounded-full bg-agent" />
          {state.sessions.length} session{state.sessions.length === 1 ? '' : 's'}
        </Badge>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="space-y-3 p-3">
          {activeSession.isDemo ? (
            <div className="flex items-start gap-2 rounded-lg border border-agent/25 bg-agent/[0.07] p-2.5">
              <Wand2 className="mt-0.5 size-3.5 shrink-0 text-agent-soft" />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium text-agent-soft">Sample session loaded</p>
                <p className="mt-0.5 text-[10px] leading-relaxed text-zinc-400">
                  Edit the inputs and run the pipeline to call the real FastAPI backend, or create a
                  blank session.
                </p>
              </div>
              <button
                type="button"
                onClick={createSession}
                className="shrink-0 rounded p-1 text-agent-soft transition hover:bg-agent/10"
                aria-label="Create blank session"
              >
                <Plus className="size-3.5" />
              </button>
            </div>
          ) : null}

          {inputsLocked ? (
            <div className="flex items-start gap-2 rounded-lg border border-warn/25 bg-warn/[0.07] p-2.5">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warn" />
              <p className="text-[10px] leading-relaxed text-warn/90">
                This session is {activeSession.phase}. Inputs are frozen to match the approved
                snapshot. Create a new session or re-run to change them.
              </p>
            </div>
          ) : null}

          {/* ---------------------------------------------------------- */}
          {/* Master resume                                              */}
          {/* ---------------------------------------------------------- */}
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center gap-2">
                <FileText className="size-3.5 text-zinc-400" />
                <CardTitle>Master resume</CardTitle>
              </div>
              <Badge tone={inputs.resumeText ? 'match' : 'outline'} dot>
                {inputs.resumeText ? 'verified source' : 'missing'}
              </Badge>
            </CardHeader>
            <CardContent className="space-y-2.5 pt-1">
              <div className="flex items-center gap-2">
                <Segmented<'upload' | 'paste'>
                  value={sourceTab}
                  onValueChange={setSourceTab}
                  size="sm"
                  ariaLabel="Resume source mode"
                  options={[
                    { value: 'upload', label: 'Upload' },
                    { value: 'paste', label: 'Paste / edit' },
                  ]}
                />
                <span className="ml-auto font-mono text-[9px] text-zinc-600">
                  {stats.words.toLocaleString()} words
                </span>
              </div>

              {sourceTab === 'upload' ? (
                <div
                  onDragOver={(event) => {
                    event.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={onDrop}
                  className={cn(
                    'relative flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-3 py-5 text-center transition-colors',
                    dragActive
                      ? 'border-agent/70 bg-agent/10'
                      : 'border-line bg-black/20 hover:border-zinc-600',
                  )}
                >
                  {uploading ? (
                    <Loader2 className="size-5 animate-spin text-agent-soft" />
                  ) : (
                    <UploadCloud className={cn('size-5', dragActive ? 'text-agent-soft' : 'text-zinc-500')} />
                  )}
                  <div>
                    <p className="text-[11px] font-medium text-zinc-300">
                      {uploading ? 'Extracting text…' : 'Drop PDF, DOCX, JSON, TXT, or MD'}
                    </p>
                    <p className="mt-0.5 text-[10px] text-zinc-500">Server-side parse · 12 MB max</p>
                  </div>
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => fileRef.current?.click()}
                    disabled={uploading || inputsLocked}
                  >
                    Browse files
                  </Button>
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".pdf,.docx,.json,.txt,.md,.markdown"
                    disabled={inputsLocked}
                    className="sr-only"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void handleFile(file);
                      event.target.value = '';
                    }}
                  />
                </div>
              ) : (
                <Textarea
                  value={inputs.resumeText}
                  disabled={inputsLocked}
                  onChange={(event) => updateInput({ resumeText: event.target.value })}
                  placeholder="Paste the full master resume. Headings like SUMMARY, EXPERIENCE, PROJECTS, and SKILLS improve section matching."
                  className="min-h-[132px] text-[11px] leading-relaxed"
                  aria-label="Master resume text"
                />
              )}

              {inputs.resumeFileName ? (
                <div className="flex items-center gap-2 rounded-md border border-line/70 bg-white/[0.025] px-2 py-1.5">
                  <FileText className="size-3.5 shrink-0 text-match" />
                  <span className="min-w-0 flex-1 truncate font-mono text-[10px] text-zinc-300">
                    {inputs.resumeFileName}
                  </span>
                  <span className="hidden font-mono text-[9px] text-zinc-600 sm:block">
                    {stats.sections} sections
                  </span>
                  <Tooltip content="Replace file">
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      disabled={inputsLocked}
                      className="rounded p-1 text-zinc-500 hover:text-foreground disabled:opacity-40"
                      aria-label="Replace resume file"
                    >
                      <FolderOpen className="size-3" />
                    </button>
                  </Tooltip>
                  <Tooltip content="Clear source">
                    <button
                      type="button"
                      onClick={() => updateInput({ resumeFileName: null, resumeText: '' })}
                      disabled={inputsLocked}
                      className="rounded p-1 text-zinc-500 hover:text-danger disabled:opacity-40"
                      aria-label="Clear resume"
                    >
                      <X className="size-3" />
                    </button>
                  </Tooltip>
                </div>
              ) : null}

              {uploadError ? (
                <p className="flex items-start gap-1.5 rounded-md border border-danger/25 bg-danger/8 px-2 py-1.5 text-[10px] leading-snug text-danger">
                  <AlertTriangle className="mt-0.5 size-3 shrink-0" />
                  {uploadError}
                </p>
              ) : null}

              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { label: 'Sections', value: stats.sections },
                  { label: 'Roles', value: stats.roles },
                  { label: 'Skills', value: stats.skills },
                  { label: 'Projects', value: stats.projects },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="rounded-md border border-line/70 bg-black/20 px-1.5 py-1.5 text-center"
                  >
                    <p className="font-mono text-[13px] font-semibold tabular-nums text-zinc-200">
                      {item.value}
                    </p>
                    <p className="mt-0.5 font-mono text-[8px] uppercase tracking-wider text-zinc-600">
                      {item.label}
                    </p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <CandidateFactEditor />

          {/* ---------------------------------------------------------- */}
          {/* Target job                                                 */}
          {/* ---------------------------------------------------------- */}
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center gap-2">
                <Building2 className="size-3.5 text-zinc-400" />
                <CardTitle>Target job description</CardTitle>
              </div>
              {activeSession.requirements ? (
                <Badge tone="agent" dot>
                  parsed
                </Badge>
              ) : (
                <Badge tone="outline">not parsed</Badge>
              )}
            </CardHeader>
            <CardContent className="space-y-2.5 pt-1">
              <div className="flex items-center gap-2">
                <Segmented<JobInputMode>
                  value={inputs.jobInputMode}
                  onValueChange={(mode) => {
                    if (inputsLocked) return;
                    updateInput({ jobInputMode: mode });
                  }}
                  size="sm"
                  ariaLabel="Job description source"
                  options={[
                    { value: 'paste', label: 'Paste JD', icon: <FileText className="size-3" /> },
                    { value: 'url', label: 'From URL', icon: <Link2 className="size-3" /> },
                  ]}
                />
                {inputs.jobInputMode === 'paste' ? (
                  <button
                    type="button"
                    onClick={() => updateInput({ jobDescription: JOB_DESCRIPTION })}
                    disabled={inputsLocked}
                    className="ml-auto inline-flex items-center gap-1 text-[9px] font-medium uppercase tracking-wider text-zinc-500 transition hover:text-agent-soft disabled:opacity-40"
                  >
                    <Sparkles className="size-3" />
                    sample
                  </button>
                ) : null}
              </div>

              {inputs.jobInputMode === 'paste' ? (
                <Textarea
                  value={inputs.jobDescription}
                  disabled={inputsLocked}
                  onChange={(event) => updateInput({ jobDescription: event.target.value })}
                  placeholder="Paste the target job description. The JD Deconstructor extracts required skills, preferred skills, seniority, and domain KPIs."
                  className="min-h-[118px] text-[11px] leading-relaxed"
                  aria-label="Job description"
                />
              ) : (
                <div className="space-y-1.5">
                  <Input
                    type="url"
                    value={inputs.jobUrl}
                    disabled={inputsLocked}
                    onChange={(event) => updateInput({ jobUrl: event.target.value })}
                    placeholder="https://company.com/jobs/staff-ai-engineer"
                    className="text-[11px]"
                    aria-label="Job posting URL"
                  />
                  <p className="text-[9px] leading-relaxed text-zinc-600">
                    The backend fetches and sanitizes the posting (SSRF-safe) when you analyze.
                  </p>
                </div>
              )}

              {activeSession.requirements ? (
                <div className="rounded-md border border-line/70 bg-black/20 p-2">
                  <div className="flex items-center gap-1.5">
                    <p className="min-w-0 flex-1 truncate text-[11px] font-medium text-zinc-200">
                      {activeSession.requirements.title || 'Untitled role'}
                    </p>
                    <Badge tone="outline">{activeSession.requirements.seniority}</Badge>
                  </div>
                  <p className="mt-0.5 truncate text-[10px] text-zinc-500">
                    {activeSession.requirements.company || 'Unknown company'}
                    {activeSession.requirements.domain ? ` · ${activeSession.requirements.domain}` : ''}
                    {activeSession.requirements.years_experience
                      ? ` · ${activeSession.requirements.years_experience}+ yrs`
                      : ''}
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    <Badge tone="match">{activeSession.requirements.required_skills.length} required</Badge>
                    <Badge tone="warn">{activeSession.requirements.preferred_skills.length} preferred</Badge>
                    <Badge tone="neutral">
                      {activeSession.requirements.responsibilities.length} responsibilities
                    </Badge>
                  </div>
                  {activeSession.requirements.education.length ? (
                    <p className="mt-1.5 flex items-start gap-1 text-[9px] leading-snug text-zinc-500">
                      <GraduationCap className="mt-0.5 size-2.5 shrink-0" />
                      <span className="line-clamp-2">{activeSession.requirements.education.join(' · ')}</span>
                    </p>
                  ) : null}
                  {activeSession.requirements.certifications.length ? (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {activeSession.requirements.certifications.slice(0, 4).map((certification) => (
                        <Badge key={certification} tone="agent" className="py-0 text-[8px]">
                          <Award className="size-2.5" />
                          {certification}
                        </Badge>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <FieldLabel htmlFor="seniority">Target seniority</FieldLabel>
                  <Select
                    id="seniority"
                    value={inputs.seniority}
                    disabled={inputsLocked}
                    onChange={(event) =>
                      updateInput({ seniority: event.target.value as SeniorityOption })
                    }
                    options={[
                      { value: 'auto', label: 'Auto-detect' },
                      { value: 'mid', label: 'Mid-level' },
                      { value: 'senior', label: 'Senior' },
                      { value: 'staff', label: 'Staff' },
                    ]}
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="mode">Optimization mode</FieldLabel>
                  <Select
                    id="mode"
                    value={inputs.optimizationMode}
                    disabled={inputsLocked}
                    onChange={(event) =>
                      updateInput({ optimizationMode: event.target.value as OptimizationMode })
                    }
                    options={[
                      { value: 'balanced', label: 'Balanced' },
                      { value: 'strict_one_page', label: 'Strict 1-page' },
                      { value: 'keyword_aggressive', label: 'Keyword aggressive' },
                    ]}
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* ---------------------------------------------------------- */}
          {/* Run                                                        */}
          {/* ---------------------------------------------------------- */}
          <div className="rounded-xl border border-line bg-panel/70 p-2.5">
            {isAnalyzing ? (
              <Button
                variant="danger"
                size="lg"
                className="w-full justify-between"
                onClick={stop}
              >
                <span className="flex items-center gap-2">
                  <Square className="size-3.5 fill-current" />
                  Stop Generation
                </span>
                <span className="font-mono text-[10px] tabular-nums text-danger/80">
                  {formatClock(elapsed)}
                </span>
              </Button>
            ) : (
              <Button
                variant="primary"
                size="lg"
                className="w-full justify-between"
                onClick={() => void analyze()}
                disabled={!canRun || inputsLocked}
              >
                <span className="flex items-center gap-2">
                  <Sparkles className="size-4" />
                  Analyze & Tailor Resume
                </span>
                <span className="font-mono text-[9px] uppercase tracking-wider text-white/60">
                  ↵ run
                </span>
              </Button>
            )}

            {isAnalyzing ? (
              <div className="mt-2 space-y-1.5">
                <div className="flex items-center justify-between font-mono text-[9px] uppercase tracking-wider text-zinc-500">
                  <span className="flex items-center gap-1.5">
                    <Loader2 className="size-3 animate-spin text-agent-soft" />
                    {runningStep?.label ?? 'Waiting for approval gate'}
                  </span>
                  <span>
                    {completedSteps}/4 stages
                  </span>
                </div>
                <div className="h-1 overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-[width] duration-700"
                    style={{ width: `${Math.max(8, (completedSteps / 4) * 100)}%` }}
                  />
                </div>
              </div>
            ) : (
              <p className="mt-2 flex items-start gap-1.5 text-[9px] leading-relaxed text-zinc-600">
                <ShieldCheck className="mt-0.5 size-3 shrink-0 text-match/70" />
                Pauses at the human approval gate. Nothing is exported until you approve.
              </p>
            )}

            {!canRun && !isAnalyzing ? (
              <p className="mt-1.5 text-[9px] leading-relaxed text-warn/80">
                Add a master resume and a target JD to unlock the pipeline.
              </p>
            ) : null}
          </div>

          {/* ---------------------------------------------------------- */}
          {/* Truth guardrails                                           */}
          {/* ---------------------------------------------------------- */}
          <Card>
            <CardHeader className="pb-1.5">
              <div className="flex items-center gap-2">
                <ShieldCheck className="size-3.5 text-match" />
                <CardTitle>Truth guardrails</CardTitle>
              </div>
              <Badge tone={activeSession.errors.length ? 'warn' : 'match'} dot>
                {activeSession.errors.length ? 'attention' : 'grounded'}
              </Badge>
            </CardHeader>
            <CardContent className="pt-1">
              <div className="grid grid-cols-2 gap-1.5">
                <div className="rounded-md border border-line/60 bg-black/20 px-2 py-1.5">
                  <p className="font-mono text-[13px] font-semibold text-match">
                    {activeSession.generation?.grounded_fact_ids.length ?? 0}
                  </p>
                  <p className="font-mono text-[8px] uppercase tracking-wider text-zinc-600">
                    grounded facts
                  </p>
                </div>
                <div className="rounded-md border border-line/60 bg-black/20 px-2 py-1.5">
                  <p className="font-mono text-[13px] font-semibold text-warn">
                    {activeSession.generation?.ungrounded_flags.length ?? 0}
                  </p>
                  <p className="font-mono text-[8px] uppercase tracking-wider text-zinc-600">
                    omitted claims
                  </p>
                </div>
              </div>
              {activeSession.generation?.ungrounded_flags.length ? (
                <ul className="mt-2 space-y-1">
                  {activeSession.generation.ungrounded_flags.slice(0, 3).map((flag) => (
                    <li key={flag} className="flex items-start gap-1.5 text-[9px] leading-snug text-warn/85">
                      <AlertTriangle className="mt-0.5 size-2.5 shrink-0" />
                      <span className="line-clamp-2">{flag}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-[9px] leading-relaxed text-zinc-600">
                  Verified facts are preferred. Claimed-only facts are flagged, never silently promoted.
                </p>
              )}
              {activeSession.generation?.grounded_fact_ids.length ? (
                <details className="mt-2 border-t border-line/60 pt-2">
                  <summary className="cursor-pointer list-none font-mono text-[8px] uppercase tracking-wider text-zinc-500 transition hover:text-zinc-300">
                    Grounded fact ids · {activeSession.generation.grounded_fact_ids.length}
                  </summary>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {activeSession.generation.grounded_fact_ids.slice(0, 12).map((factId) => (
                      <span
                        key={factId}
                        className="rounded bg-black/30 px-1 py-0.5 font-mono text-[8px] text-zinc-500 ring-1 ring-line/60"
                      >
                        {factId}
                      </span>
                    ))}
                    {activeSession.generation.grounded_fact_ids.length > 12 ? (
                      <span className="rounded bg-black/30 px-1 py-0.5 font-mono text-[8px] text-zinc-600 ring-1 ring-line/60">
                        +{activeSession.generation.grounded_fact_ids.length - 12}
                      </span>
                    ) : null}
                  </div>
                </details>
              ) : null}
              {activeSession.errors.length ? (
                <ul className="mt-2 space-y-1 border-t border-line/60 pt-2">
                  {activeSession.errors.slice(0, 3).map((error) => (
                    <li key={error} className="flex items-start gap-1.5 text-[9px] leading-snug text-danger/85">
                      <X className="mt-0.5 size-2.5 shrink-0" />
                      <span className="line-clamp-2">{error}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </CardContent>
          </Card>

          {/* ---------------------------------------------------------- */}
          {/* Session history                                            */}
          {/* ---------------------------------------------------------- */}
          <Card>
            <CardHeader className="pb-1.5">
              <div className="flex items-center gap-2">
                <History className="size-3.5 text-zinc-400" />
                <CardTitle>Session history</CardTitle>
              </div>
              <button
                type="button"
                onClick={createSession}
                className="inline-flex items-center gap-1 rounded px-1 py-0.5 text-[9px] uppercase tracking-wider text-zinc-500 transition hover:text-agent-soft"
              >
                <Plus className="size-3" />
                new
              </button>
            </CardHeader>
            <CardContent className="space-y-1 pt-1">
              {state.sessions.slice(0, 5).map((session) => {
                const active = session.id === activeSession.id;
                const done = session.agentSteps.filter((step) => step.status === 'completed').length;
                return (
                  <button
                    key={session.id}
                    type="button"
                    onClick={() => selectSession(session.id)}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-md border px-2 py-1.5 text-left transition-colors',
                      active
                        ? 'border-agent/30 bg-agent/[0.07]'
                        : 'border-transparent hover:border-line hover:bg-white/[0.03]',
                    )}
                  >
                    <span
                      className={cn(
                        'size-1.5 shrink-0 rounded-full',
                        session.phase === 'approved'
                          ? 'bg-match'
                          : session.phase === 'analyzing'
                            ? 'bg-agent animate-pulse'
                            : session.phase === 'rejected'
                              ? 'bg-danger'
                              : session.phase === 'review'
                                ? 'bg-warn'
                                : 'bg-zinc-600',
                      )}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[10px] font-medium text-zinc-200">
                        {session.company} · {session.role}
                      </span>
                      <span className="mt-0.5 block font-mono text-[8px] uppercase tracking-wider text-zinc-600">
                        {session.phase} · {done}/4 stages · {session.liveAtsScore}% ATS
                      </span>
                    </span>
                    <ChevronRight className={cn('size-3 shrink-0', active ? 'text-agent-soft' : 'text-zinc-700')} />
                  </button>
                );
              })}
            </CardContent>
          </Card>

          <div className="flex items-center gap-1.5 px-1 pb-2 text-[9px] text-zinc-600">
            <Clock3 className="size-3" />
            {activeSession.elapsedMs
              ? `Last pipeline run ${(activeSession.elapsedMs / 1000).toFixed(1)}s`
              : 'No pipeline run yet'}
            <Circle className="size-1" />
            <RotateCcw className="size-3" />
            state persists locally
          </div>
        </div>
      </div>

      <div className="shrink-0 border-t border-line/80 px-3 py-2">
        <div className="flex items-center gap-1 font-mono text-[8px] uppercase tracking-wider text-zinc-600">
          <Check className="size-2.5 text-match/70" />
          POST /analyze
          <ChevronRight className="size-2.5" />
          /approve
          <ChevronRight className="size-2.5" />
          /finalize
        </div>
        <Separator className="my-1.5" />
        <p className="flex items-center gap-1.5 text-[9px] text-zinc-600">
          <ShieldCheck className="size-3 text-match/60" />
          Optional <code className="font-mono text-zinc-500">X-API-Key</code> is added server-side by the
          proxy.
        </p>
      </div>
    </div>
  );
}
