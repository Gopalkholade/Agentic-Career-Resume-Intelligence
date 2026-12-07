'use client';

import { useEffect } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useWorkspace } from '@/lib/store';
import type { ToastMessage } from '@/lib/types';
import { cn } from '@/lib/utils';

const toneStyles: Record<ToastMessage['tone'], { ring: string; icon: typeof Info; iconClass: string }> = {
  info: { ring: 'border-agent/30', icon: Info, iconClass: 'text-agent-soft' },
  success: { ring: 'border-match/30', icon: CheckCircle2, iconClass: 'text-match' },
  warning: { ring: 'border-warn/30', icon: AlertTriangle, iconClass: 'text-warn' },
  error: { ring: 'border-danger/30', icon: XCircle, iconClass: 'text-danger' },
};

function Toast({ toast }: { toast: ToastMessage }) {
  const { dismissToast } = useWorkspace();
  const style = toneStyles[toast.tone];
  const Icon = style.icon;

  useEffect(() => {
    const timer = window.setTimeout(() => dismissToast(toast.id), 5600);
    return () => window.clearTimeout(timer);
  }, [toast.id, dismissToast]);

  return (
    <div
      role="status"
      className={cn(
        'animate-in pointer-events-auto flex w-[340px] max-w-[calc(100vw-2rem)] items-start gap-2.5 rounded-xl border bg-zinc-950/95 p-3 shadow-2xl shadow-black/60 backdrop-blur-xl',
        style.ring,
      )}
    >
      <Icon className={cn('mt-0.5 size-4 shrink-0', style.iconClass)} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-foreground">{toast.title}</p>
        {toast.detail ? (
          <p className="mt-1 line-clamp-3 text-[11px] leading-relaxed text-muted-foreground">{toast.detail}</p>
        ) : null}
      </div>
      <button
        type="button"
        onClick={() => dismissToast(toast.id)}
        className="rounded p-0.5 text-zinc-500 transition hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agent/70"
        aria-label="Dismiss notification"
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
}

export function Toaster() {
  const { state } = useWorkspace();
  if (!state.toasts.length) return null;
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[100] flex flex-col items-end gap-2 no-print">
      {state.toasts.map((toast) => (
        <Toast key={toast.id} toast={toast} />
      ))}
    </div>
  );
}
