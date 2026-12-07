'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function Tooltip({
  content,
  children,
  side = 'top',
  className,
}: {
  content: ReactNode;
  children: ReactNode;
  side?: 'top' | 'bottom' | 'left' | 'right';
  className?: string;
}) {
  const position =
    side === 'top'
      ? 'bottom-[calc(100%+6px)] left-1/2 -translate-x-1/2'
      : side === 'bottom'
        ? 'top-[calc(100%+6px)] left-1/2 -translate-x-1/2'
        : side === 'left'
          ? 'right-[calc(100%+6px)] top-1/2 -translate-y-1/2'
          : 'left-[calc(100%+6px)] top-1/2 -translate-y-1/2';

  return (
    <span className={cn('group/tooltip relative inline-flex', className)}>
      {children}
      <span
        role="tooltip"
        className={cn(
          'pointer-events-none absolute z-50 w-max max-w-56 rounded-md border border-line bg-zinc-900 px-2 py-1 text-[11px] leading-snug text-zinc-200 opacity-0 shadow-xl transition-opacity duration-100 group-hover/tooltip:opacity-100 group-focus-within/tooltip:opacity-100',
          position,
        )}
      >
        {content}
      </span>
    </span>
  );
}
