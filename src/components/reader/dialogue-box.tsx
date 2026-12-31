"use client";

import { Icon } from "@/components/ui/icon";
import type { DialogueLine } from "@/engine/dialogue";
import { cn } from "@/lib/cn";

export function DialogueBox({ line, onAdvance, busy = false }: { line: DialogueLine; onAdvance: () => void; busy?: boolean }) {
  return (
    <button
      type="button"
      onClick={onAdvance}
      disabled={busy}
      data-slot="dialogue"
      className="animate-rise-in relative block w-full rounded-3xl border border-white/10 bg-ink-950/85 p-6 pt-8 text-left shadow-2xl backdrop-blur-xl md:p-8"
    >
      {line.speakerName && (
        <span className={cn("absolute -top-4 left-6 rounded-full px-4 py-1.5 text-sm font-bold", line.kind === "thought" ? "bg-ink-600 text-cream-50" : "bg-ember text-ink-950")}>
          {line.speakerName}
          {line.kind === "thought" && <span className="font-normal text-cream-300"> · pensée</span>}
        </span>
      )}
      <span aria-live="polite" className={cn("block min-h-20 text-lg leading-relaxed md:text-xl md:leading-relaxed", line.kind !== "speech" && "font-display text-cream-100 italic")}>
        {line.text}
      </span>
      <span className="mt-3 flex items-center justify-end gap-1 text-xs font-bold tracking-wider text-ember-300 uppercase">
        Continuer <Icon name="chevronRight" className="size-4" />
      </span>
    </button>
  );
}
