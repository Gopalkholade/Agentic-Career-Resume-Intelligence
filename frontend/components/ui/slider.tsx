'use client';

import { cn } from '@/lib/utils';

export function Slider({
  value,
  min,
  max,
  step = 0.5,
  onValueChange,
  label,
  displayValue,
  className,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onValueChange: (value: number) => void;
  label?: string;
  displayValue?: string;
  className?: string;
}) {
  const percent = ((value - min) / (max - min)) * 100;
  return (
    <div className={cn('space-y-2', className)}>
      {label || displayValue ? (
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{label}</span>
          <span className="font-mono text-[11px] text-foreground">{displayValue}</span>
        </div>
      ) : null}
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        onChange={(event) => onValueChange(Number(event.target.value))}
        className="ui-slider h-1.5 w-full cursor-pointer appearance-none rounded-full"
        style={{
          background: `linear-gradient(to right, var(--accent-agent) 0%, var(--accent-agent) ${percent}%, #27272a ${percent}%, #27272a 100%)`,
        }}
      />
    </div>
  );
}
