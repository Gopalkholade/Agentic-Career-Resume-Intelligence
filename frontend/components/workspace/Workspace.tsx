'use client';

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { PanelLeft, PanelRight, Workflow } from 'lucide-react';
import { HeaderBar } from './HeaderBar';
import { ContextSidebar } from './ContextSidebar';
import { AgentWorkbench } from './AgentWorkbench';
import { DocumentPreviewPane } from './DocumentPreviewPane';
import { ResumePaper } from './ResumePaper';
import { Toaster } from './Toaster';
import { Segmented } from '@/components/ui/segmented';
import { useWorkspace } from '@/lib/store';
import { clamp, cn } from '@/lib/utils';

type DragTarget = 'left' | 'right';
type MobilePane = 'context' | 'agent' | 'preview';

function useDesktopLayout(): boolean {
  const [isDesktop, setIsDesktop] = useState(true);
  useEffect(() => {
    const media = window.matchMedia('(min-width: 1024px)');
    const update = () => setIsDesktop(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return isDesktop;
}

export function Workspace() {
  const { activeSession } = useWorkspace();
  const containerRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState({ left: 24, right: 30 });
  const [mobilePane, setMobilePane] = useState<MobilePane>('agent');
  const isDesktop = useDesktopLayout();
  const dragRef = useRef<{
    target: DragTarget;
    startX: number;
    startLeft: number;
    startRight: number;
    width: number;
  } | null>(null);

  const onPointerDown = useCallback(
    (target: DragTarget) => (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!containerRef.current) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      dragRef.current = {
        target,
        startX: event.clientX,
        startLeft: layout.left,
        startRight: layout.right,
        width: containerRef.current.getBoundingClientRect().width,
      };
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
    },
    [layout.left, layout.right],
  );

  useEffect(() => {
    function onMove(event: PointerEvent) {
      const drag = dragRef.current;
      if (!drag) return;
      const delta = ((event.clientX - drag.startX) / drag.width) * 100;
      if (drag.target === 'left') {
        const maxLeft = 100 - drag.startRight - 34;
        setLayout((current) => ({
          ...current,
          left: clamp(drag.startLeft + delta, 18, Math.max(18, maxLeft)),
        }));
      } else {
        const maxRight = 100 - drag.startLeft - 34;
        setLayout((current) => ({
          ...current,
          right: clamp(drag.startRight - delta, 24, Math.max(24, maxRight)),
        }));
      }
    }
    function onUp() {
      if (!dragRef.current) return;
      dragRef.current = null;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, []);

  const center = 100 - layout.left - layout.right;

  return (
    <div className="app-grid flex h-dvh w-full flex-col overflow-hidden">
      <HeaderBar />

      {isDesktop ? (
        <div className="flex min-h-0 flex-1" ref={containerRef}>
        <aside
          className="flex min-h-0 shrink-0 flex-col border-r border-line/80 panel-surface"
          style={{ width: `${layout.left}%` }}
          aria-label="Context and ground truth"
        >
          <ContextSidebar />
        </aside>

        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize context pane"
          onPointerDown={onPointerDown('left')}
          className="group relative z-20 -ml-px w-px shrink-0 cursor-col-resize bg-line transition-colors hover:bg-agent/70"
        >
          <span className="absolute inset-y-0 -left-1.5 -right-1.5" />
        </div>

        <main
          className="flex min-h-0 min-w-0 flex-col bg-canvas/40"
          style={{ width: `${center}%` }}
          aria-label="Agent workbench"
        >
          <AgentWorkbench />
        </main>

        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize preview pane"
          onPointerDown={onPointerDown('right')}
          className="group relative z-20 -mr-px w-px shrink-0 cursor-col-resize bg-line transition-colors hover:bg-agent/70"
        >
          <span className="absolute inset-y-0 -left-1.5 -right-1.5" />
        </div>

        <aside
          className="flex min-h-0 shrink-0 flex-col border-l border-line/80 panel-surface"
          style={{ width: `${layout.right}%` }}
          aria-label="Live document preview"
        >
          <DocumentPreviewPane />
        </aside>
      </div>
      ) : (
        /* Compact layout for narrow viewports: one pane at a time. */
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-center justify-between border-b border-line px-3 py-2">
            <Segmented<MobilePane>
              value={mobilePane}
              onValueChange={setMobilePane}
              ariaLabel="Workspace pane"
              options={[
                { value: 'context', label: 'Context', icon: <PanelLeft className="size-3" /> },
                { value: 'agent', label: 'Workbench', icon: <Workflow className="size-3" /> },
                { value: 'preview', label: 'Preview', icon: <PanelRight className="size-3" /> },
              ]}
            />
            <span className="font-mono text-[10px] text-muted-foreground">condensed layout</span>
          </div>
          <div className="flex min-h-0 flex-1 flex-col">
            <div className={cn('min-h-0 flex-1 flex-col', mobilePane === 'context' ? 'flex' : 'hidden')}>
              <ContextSidebar />
            </div>
            <div className={cn('min-h-0 flex-1 flex-col', mobilePane === 'agent' ? 'flex' : 'hidden')}>
              <AgentWorkbench />
            </div>
            <div className={cn('min-h-0 flex-1 flex-col', mobilePane === 'preview' ? 'flex' : 'hidden')}>
              <DocumentPreviewPane />
            </div>
          </div>
        </div>
      )}
      {/* Always-present print source: works in X-Ray mode and on mobile. */}
      {activeSession ? (
        <div className="print-only" aria-hidden="true">
          <ResumePaper id="resume-paper" session={activeSession} />
        </div>
      ) : null}
      <Toaster />
    </div>
  );
}
