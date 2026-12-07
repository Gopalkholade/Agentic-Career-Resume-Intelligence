import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

type BadgeTone = 'agent' | 'match' | 'warn' | 'danger' | 'neutral' | 'outline' | 'paper';

const tones: Record<BadgeTone, string> = {
  agent: 'bg-agent/12 text-agent-soft border-agent/30',
  match: 'bg-match/12 text-match border-match/30',
  warn: 'bg-warn/12 text-warn border-warn/30',
  danger: 'bg-danger/12 text-danger border-danger/30',
  neutral: 'bg-white/[0.06] text-muted-foreground border-line',
  outline: 'bg-transparent text-muted-foreground border-line',
  paper: 'bg-ink text-white border-transparent',
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  dot?: boolean;
}

export function Badge({ className, tone = 'neutral', dot, children, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em]',
        tones[tone],
        className,
      )}
      {...props}
    >
      {dot ? <span className="size-1.5 rounded-full bg-current" aria-hidden /> : null}
      {children}
    </span>
  );
}
