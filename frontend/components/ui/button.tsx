'use client';

import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

type Variant = 'primary' | 'secondary' | 'ghost' | 'outline' | 'danger' | 'success' | 'subtle';
type Size = 'xs' | 'sm' | 'md' | 'lg' | 'icon' | 'icon-sm';

const variants: Record<Variant, string> = {
  primary:
    'bg-agent text-white shadow-[0_8px_24px_-12px_rgba(99,102,241,0.9)] hover:bg-agent/90 active:bg-agent/80 border border-agent/60',
  secondary:
    'bg-white/[0.06] text-foreground border border-line hover:bg-white/[0.1] active:bg-white/[0.08]',
  subtle:
    'bg-white/[0.03] text-muted-foreground border border-transparent hover:bg-white/[0.06] hover:text-foreground',
  ghost:
    'bg-transparent text-muted-foreground border border-transparent hover:bg-white/[0.06] hover:text-foreground',
  outline:
    'bg-transparent text-foreground border border-line hover:border-zinc-600 hover:bg-white/[0.04]',
  danger:
    'bg-danger/12 text-danger border border-danger/30 hover:bg-danger/20 active:bg-danger/25',
  success:
    'bg-match/14 text-match border border-match/30 hover:bg-match/22 active:bg-match/25',
};

const sizes: Record<Size, string> = {
  xs: 'h-7 px-2 text-[11px] gap-1.5 rounded-md',
  sm: 'h-8 px-2.5 text-xs gap-1.5 rounded-md',
  md: 'h-9.5 px-3.5 text-sm gap-2 rounded-lg',
  lg: 'h-11 px-5 text-sm gap-2 rounded-lg',
  icon: 'size-9 rounded-lg',
  'icon-sm': 'size-7 rounded-md',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = 'secondary', size = 'md', loading, disabled, children, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      className={cn(
        'inline-flex select-none items-center justify-center whitespace-nowrap font-medium outline-none transition-[background-color,border-color,color,box-shadow,transform] duration-150',
        'focus-visible:ring-2 focus-visible:ring-agent/70 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas',
        'disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-45',
        'active:translate-y-px',
        variants[variant],
        sizes[size],
        className,
      )}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
      {children}
    </button>
  );
});
