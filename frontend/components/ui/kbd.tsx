import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export function Kbd({ className, ...props }: HTMLAttributes<HTMLElement>) {
  return (
    <kbd
      className={cn(
        'inline-flex h-5 min-w-5 items-center justify-center rounded border border-line bg-white/[0.04] px-1 font-mono text-[10px] text-muted-foreground',
        className,
      )}
      {...props}
    />
  );
}
