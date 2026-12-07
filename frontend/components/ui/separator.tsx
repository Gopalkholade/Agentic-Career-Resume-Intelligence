import { cn } from '@/lib/utils';

export function Separator({
  orientation = 'horizontal',
  className,
  label,
}: {
  orientation?: 'horizontal' | 'vertical';
  className?: string;
  label?: string;
}) {
  if (label) {
    return (
      <div className={cn('flex items-center gap-2 text-[10px] uppercase tracking-[0.14em] text-zinc-600', className)}>
        <span className="h-px flex-1 bg-line" />
        <span>{label}</span>
        <span className="h-px flex-1 bg-line" />
      </div>
    );
  }
  return (
    <div
      role="separator"
      aria-orientation={orientation}
      className={cn(orientation === 'horizontal' ? 'h-px w-full' : 'h-full w-px', 'bg-line', className)}
    />
  );
}
