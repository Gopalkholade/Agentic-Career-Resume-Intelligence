'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronsLeftRight,
  FileText,
  LayoutTemplate,
  Lock,
  Minus,
  MonitorPlay,
  Plus,
  Printer,
  Ruler,
  ScanLine,
  Sparkles,
  Type,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { fontLabel, RESUME_FONTS } from '@/lib/fonts';
import { useWorkspace } from '@/lib/store';
import { printPreview } from '@/lib/export';
import type { FontId, PreviewMode, TemplateId } from '@/lib/types';
import { clamp, cn } from '@/lib/utils';
import { AtsXRay } from './AtsXRay';
import { ResumePaper } from './ResumePaper';

const TEMPLATES: Array<{ value: TemplateId; label: string }> = [
  { value: 'modern', label: 'Modern · single column' },
  { value: 'executive', label: 'Executive · centered' },
  { value: 'academic', label: 'Academic · classic' },
];

const FONT_OPTIONS: Array<{ value: FontId; label: string }> = RESUME_FONTS.map((font) => ({
  value: font.id,
  label: `${font.label} · ${font.category}`,
}));

// A US Letter page at 96 CSS pixels per inch. Keeping the paper at its real
// dimensions and scaling the *container* preserves the intended typography.
const PAGE_WIDTH = 816;
const PAGE_HEIGHT = 1056;
const ZOOM_LEVELS = [0.8, 1, 1.25, 1.5] as const;

export function DocumentPreviewPane() {
  const {
    activeSession,
    setPreviewMode,
    setTemplate,
    setFontId,
    setFontScale,
    setAutoFit,
    notify,
  } = useWorkspace();

  const scrollRef = useRef<HTMLDivElement>(null);
  const paperRef = useRef<HTMLElement | null>(null);
  const [zoomIndex, setZoomIndex] = useState(1);
  const [viewportWidth, setViewportWidth] = useState(0);
  const [contentHeight, setContentHeight] = useState(PAGE_HEIGHT);

  const { previewMode, template, fontId, fontScale, autoFitOnePage, phase } = activeSession;
  const approved = phase === 'approved';
  const zoom = ZOOM_LEVELS[zoomIndex];

  const fitScale = viewportWidth > 0 ? clamp((viewportWidth - 28) / PAGE_WIDTH, 0.3, 1) : 0.58;
  const scale = fitScale * zoom;
  const pages = Math.max(1, Math.ceil((contentHeight - 4) / PAGE_HEIGHT));
  const overflow = pages > 1;

  const measure = useCallback(() => {
    const paper = paperRef.current;
    const scroll = scrollRef.current;
    if (!paper || !scroll) return;
    setViewportWidth(scroll.clientWidth);
    setContentHeight(Math.max(PAGE_HEIGHT, paper.scrollHeight));
  }, []);

  // Track the rendered paper and its natural (unscaled) content height.
  useEffect(() => {
    if (previewMode !== 'visual') {
      paperRef.current = null;
      return;
    }
    const scroll = scrollRef.current;
    if (!scroll) return;

    measure();
    const resize = new ResizeObserver(() => measure());
    resize.observe(scroll);
    window.addEventListener('resize', measure);

    // Content changes are driven by React state; re-measure after each commit.
    const raf = requestAnimationFrame(measure);
    return () => {
      resize.disconnect();
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', measure);
    };
  }, [measure, previewMode, activeSession.id, activeSession.diffs, activeSession.generation, fontScale, template, autoFitOnePage]);

  // Re-measure whenever the rendered paper node changes (mode switch, rerun).
  useEffect(() => {
    if (previewMode !== 'visual') return;
    const paper = document.getElementById('resume-paper-preview');
    paperRef.current = paper;
    if (!paper) return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(paper);
    measure();
    return () => observer.disconnect();
  }, [measure, previewMode, activeSession.id, activeSession.generation]);

  const phaseBadge =
    phase === 'approved'
      ? { tone: 'match' as const, label: 'approved' }
      : phase === 'review'
        ? { tone: 'warn' as const, label: 'in review' }
        : phase === 'analyzing'
          ? { tone: 'agent' as const, label: 'generating' }
          : phase === 'rejected'
            ? { tone: 'danger' as const, label: 'rejected' }
            : { tone: 'outline' as const, label: 'draft' };

  function changeZoom(delta: number) {
    setZoomIndex((current) => clamp(current + delta, 0, ZOOM_LEVELS.length - 1));
  }

  function handlePrint() {
    if (!approved) {
      notify('warning', 'Approval required', 'Approve the reviewed output before printing or exporting.');
      return;
    }
    printPreview();
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* -------------------------------------------------------------- */}
      {/* Header                                                          */}
      {/* -------------------------------------------------------------- */}
      <div className="shrink-0 border-b border-line/80 px-3 py-2.5">
        <div className="flex items-center gap-2">
          <div className="grid size-6 place-items-center rounded-md border border-line bg-white/[0.04]">
            <FileText className="size-3.5 text-zinc-400" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <h2 className="text-[12px] font-semibold tracking-tight text-foreground">Document</h2>
              <Badge tone={phaseBadge.tone} dot className="shrink-0">
                {phaseBadge.label}
              </Badge>
            </div>
            <p className="mt-0.5 truncate font-mono text-[9px] uppercase tracking-[0.1em] text-zinc-600">
              {template} template · {fontLabel(fontId)} · {fontScale.toFixed(1)}pt · {pages} page
              {pages === 1 ? '' : 's'}
            </p>
          </div>
          <Segmented<PreviewMode>
            value={previewMode}
            onValueChange={setPreviewMode}
            size="sm"
            ariaLabel="Preview mode"
            options={[
              { value: 'visual', label: 'Visual', icon: <MonitorPlay className="size-3" /> },
              { value: 'ats_xray', label: 'X-Ray', icon: <ScanLine className="size-3" /> },
            ]}
          />
        </div>
      </div>

      {/* -------------------------------------------------------------- */}
      {/* Toolbar                                                         */}
      {/* -------------------------------------------------------------- */}
      <div className="shrink-0 border-b border-line/60 bg-black/15 px-3 py-2">
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <label
              htmlFor="template-select"
              className="mb-1 flex items-center gap-1 text-[9px] font-semibold uppercase tracking-[0.12em] text-zinc-500"
            >
              <LayoutTemplate className="size-2.5" />
              Template
            </label>
            <Select
              id="template-select"
              value={template}
              onChange={(event) => setTemplate(event.target.value as TemplateId)}
              options={TEMPLATES}
              className="h-7 text-[10px]"
            />
          </div>
          <div className="min-w-0 flex-1">
            <label
              htmlFor="font-select"
              className="mb-1 flex items-center gap-1 text-[9px] font-semibold uppercase tracking-[0.12em] text-zinc-500"
            >
              <Type className="size-2.5" />
              Typeface
            </label>
            <Select
              id="font-select"
              value={fontId}
              onChange={(event) => setFontId(event.target.value as FontId)}
              options={FONT_OPTIONS}
              className="h-7 text-[10px]"
            />
          </div>
        </div>

        <div className="mt-2 flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <Slider
              label="Size"
              displayValue={`${fontScale.toFixed(1)}pt`}
              min={9.5}
              max={11}
              step={0.5}
              value={fontScale}
              onValueChange={setFontScale}
            />
          </div>
          <div className="flex shrink-0 items-center gap-0.5 rounded-md border border-line bg-black/25 p-0.5">
            <button
              type="button"
              onClick={() => changeZoom(-1)}
              disabled={zoomIndex === 0}
              aria-label="Zoom out"
              className="grid size-5 place-items-center rounded text-zinc-400 transition hover:bg-white/[0.06] hover:text-foreground disabled:opacity-40"
            >
              <Minus className="size-3" />
            </button>
            <span className="w-9 text-center font-mono text-[9px] tabular-nums text-zinc-400">
              {Math.round(scale * 100)}%
            </span>
            <button
              type="button"
              onClick={() => changeZoom(1)}
              disabled={zoomIndex === ZOOM_LEVELS.length - 1}
              aria-label="Zoom in"
              className="grid size-5 place-items-center rounded text-zinc-400 transition hover:bg-white/[0.06] hover:text-foreground disabled:opacity-40"
            >
              <Plus className="size-3" />
            </button>
          </div>
        </div>

        <div className="mt-2 flex items-center gap-2">
          <Switch
            checked={autoFitOnePage}
            onCheckedChange={setAutoFit}
            label="Auto-fit to 1 page"
            className="min-w-0 flex-1"
          />
        </div>

        {autoFitOnePage ? (
          <p className="mt-1.5 flex items-center gap-1 text-[9px] leading-snug text-zinc-600">
            <Sparkles className="size-2.5 shrink-0 text-agent-soft/70" />
            Fit mode pins body text to 9.5pt, the smallest supported size.
          </p>
        ) : null}
      </div>

      {/* -------------------------------------------------------------- */}
      {/* Canvas                                                          */}
      {/* -------------------------------------------------------------- */}
      {previewMode === 'ats_xray' ? (
        <AtsXRay session={activeSession} />
      ) : (
        <>
          <div className="paper-scroll min-h-0 flex-1 overflow-auto bg-[#0b0b0e]" ref={scrollRef}>
            <div className="relative flex min-h-full justify-center px-3 py-3">
              {/* ruler gutter */}
              <div className="pointer-events-none absolute inset-y-0 left-0 hidden w-6 border-r border-line/40 bg-gradient-to-r from-black/25 to-transparent sm:block">
                <div className="flex h-full flex-col justify-between py-3 pl-1 font-mono text-[7px] text-zinc-700">
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'].map((mark) => (
                    <span key={mark} className="flex items-center gap-1">
                      <span className="h-px w-1.5 bg-zinc-700" />
                      {mark}
                    </span>
                  ))}
                </div>
              </div>

              <div className="w-full min-w-0">
                <div className="mb-1.5 flex items-center justify-between px-0.5">
                  <span className="flex items-center gap-1 font-mono text-[8px] uppercase tracking-[0.14em] text-zinc-600">
                    <Ruler className="size-2.5" />
                    letter · 8.5 × 11 in
                  </span>
                  <span className="flex items-center gap-1 font-mono text-[8px] uppercase tracking-[0.14em] text-zinc-600">
                    <ChevronsLeftRight className="size-2.5" />
                    {Math.round(PAGE_WIDTH * scale)}px wide
                  </span>
                </div>

                <div className="paper-stage relative mx-auto" style={{ width: PAGE_WIDTH * scale, height: contentHeight * scale }}>
                  <div
                    className="paper-scale-wrap"
                    style={{ width: PAGE_WIDTH * scale, height: contentHeight * scale }}
                  >
                    <div
                      className="paper-transform"
                      style={{ width: PAGE_WIDTH, transform: `scale(${scale})`, transformOrigin: 'top left' }}
                    >
                      <ResumePaper
                        id="resume-paper-preview"
                        session={activeSession}
                        style={{ width: PAGE_WIDTH, minHeight: PAGE_HEIGHT }}
                      />
                    </div>
                  </div>

                  {overflow ? (
                    <>
                      <div className="page-cutoff" style={{ top: PAGE_HEIGHT * scale }}>
                        <span>page 1 ends</span>
                      </div>
                      {[2, 3, 4].map((page) =>
                        PAGE_HEIGHT * scale * page < contentHeight * scale ? (
                          <div
                            key={page}
                            className="page-cutoff opacity-50"
                            style={{ top: PAGE_HEIGHT * scale * page }}
                          >
                            <span>page {page} ends</span>
                          </div>
                        ) : null,
                      )}
                    </>
                  ) : null}
                </div>

                <div className="mt-2 flex items-center justify-between px-0.5">
                  <span className="flex items-center gap-1 font-mono text-[8px] uppercase tracking-[0.14em] text-zinc-600">
                    <span className="size-1.5 rounded-full bg-match/70" /> accepted
                    <span className="ml-2 size-1.5 rounded-full bg-warn/70" /> pending → original
                    <span className="ml-2 size-1.5 rounded-full bg-danger/60" /> rejected
                  </span>
                  <span className="font-mono text-[8px] uppercase tracking-[0.14em] text-zinc-600">
                    click a bullet to review
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* ------------------------------------------------------------ */}
          {/* Footer                                                       */}
          {/* ------------------------------------------------------------ */}
          <div className="shrink-0 border-t border-line bg-canvas/95 px-3 py-2">
            <div className="flex items-center gap-2">
              {overflow ? (
                <span className="flex min-w-0 items-center gap-1.5 rounded-md border border-danger/30 bg-danger/[0.07] px-2 py-1 text-[9px] leading-snug text-danger">
                  <AlertTriangle className="size-3 shrink-0" />
                  <span className="truncate">
                    Content spills onto page {pages}. Reduce font scale or enable auto-fit.
                  </span>
                </span>
              ) : (
                <span className="flex min-w-0 items-center gap-1.5 rounded-md border border-match/25 bg-match/[0.06] px-2 py-1 text-[9px] leading-snug text-match">
                  <span className={cn('size-1.5 rounded-full bg-match', phase === 'approved' && 'dot-pulse')} />
                  <span className="truncate">Fits on one page · ATS-safe single column</span>
                </span>
              )}
              <Button
                size="icon-sm"
                variant="outline"
                onClick={handlePrint}
                aria-label={approved ? 'Print preview' : 'Print locked until approval'}
                title={approved ? 'Print preview' : 'Approval required before printing'}
                className="shrink-0"
              >
                {approved ? <Printer className="size-3" /> : <Lock className="size-3" />}
              </Button>
            </div>
            <p className="mt-1 flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-[0.1em] text-zinc-600">
              <Lock className="size-2.5" />
              {approved
                ? 'PDF export calls /finalize · DOCX & Markdown built locally'
                : 'Export unlocks after the human approval gate'}
            </p>
          </div>
        </>
      )}
    </div>
  );
}
