'use client';

import { useEffect, useState } from 'react';
import { ArrowUp, Loader2, Sparkles, Wand2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Kbd } from '@/components/ui/kbd';
import { useWorkspace } from '@/lib/store';
import { cn } from '@/lib/utils';

const CHIPS = [
  'Shorten by 15%',
  'Quantify impact',
  'Focus on GenAI',
  'More concise',
  'Emphasize leadership',
];

export function SteeringBar() {
  const { activeSession, updateInput, analyze, isAnalyzing, notify } = useWorkspace();
  const [text, setText] = useState(activeSession.inputs.steeringInstruction);

  useEffect(() => {
    setText(activeSession.inputs.steeringInstruction);
  }, [activeSession.id, activeSession.inputs.steeringInstruction]);

  const selected = CHIPS.filter((chip) => text.toLowerCase().includes(chip.toLowerCase()));

  function toggleChip(chip: string) {
    if (isAnalyzing) return;
    const present = text.toLowerCase().includes(chip.toLowerCase());
    const next = present
      ? text
          .split(/;\s*/)
          .map((part) => part.trim())
          .filter((part) => part && part.toLowerCase() !== chip.toLowerCase())
          .join('; ')
      : [...text.split(/;\s*/).map((part) => part.trim()).filter(Boolean), chip].join('; ');
    setText(next);
    updateInput({ steeringInstruction: next });
  }

  async function submit() {
    const instruction = text.trim();
    if (!instruction) {
      notify('info', 'Add a steering instruction', 'Pick a refinement chip or describe the change you want.');
      return;
    }
    if (isAnalyzing) {
      notify('info', 'Generation is running', 'Stop the current run before steering a new one.');
      return;
    }
    updateInput({ steeringInstruction: instruction });
    notify('info', 'Steering the pipeline', 'A new traced run will replace the current draft.');
    await analyze({ steeringInstruction: instruction });
  }

  return (
    <div className="shrink-0 border-t border-line bg-canvas/95 px-3 py-2 backdrop-blur-xl">
      <div className="mb-1.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        <span className="flex shrink-0 items-center gap-1 font-mono text-[8px] uppercase tracking-wider text-zinc-600">
          <Wand2 className="size-2.5" />
          steer
        </span>
        {CHIPS.map((chip) => {
          const active = selected.includes(chip);
          return (
            <button
              key={chip}
              type="button"
              onClick={() => toggleChip(chip)}
              disabled={isAnalyzing}
              aria-pressed={active}
              className={cn(
                'shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-medium transition-colors',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-agent/70',
                active
                  ? 'border-agent/50 bg-agent/15 text-agent-soft'
                  : 'border-line bg-white/[0.025] text-zinc-500 hover:border-zinc-600 hover:text-zinc-300',
                isAnalyzing && 'cursor-not-allowed opacity-50',
              )}
            >
              {chip}
            </button>
          );
        })}
        <span className="ml-auto hidden shrink-0 items-center gap-1 font-mono text-[8px] uppercase tracking-wider text-zinc-600 lg:flex">
          <Sparkles className="size-2.5" />
          appends to JD hints
        </span>
      </div>

      <div className="flex items-center gap-1.5">
        <div className="relative flex-1">
          <Input
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              updateInput({ steeringInstruction: event.target.value });
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void submit();
              }
            }}
            placeholder="Tailor bullets for distributed infra; keep every metric grounded…"
            className="h-9 pr-16 text-[11px]"
            disabled={isAnalyzing}
            aria-label="Agent steering instruction"
          />
          <span className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 items-center gap-1 md:flex">
            <Kbd>↵</Kbd>
          </span>
        </div>
        <Button
          size="md"
          variant="primary"
          onClick={() => void submit()}
          disabled={isAnalyzing}
          className="shrink-0"
        >
          {isAnalyzing ? <Loader2 className="size-3.5 animate-spin" /> : <ArrowUp className="size-3.5" />}
          <span className="hidden sm:inline">Steer</span>
        </Button>
      </div>

      <p className="mt-1 flex items-center gap-1.5 text-[8px] leading-relaxed text-zinc-600">
        Re-runs the 4-stage pipeline as a new trace. Seniority and optimization mode are appended as
        candidate hints — never as job requirements.
      </p>
    </div>
  );
}
