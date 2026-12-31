"use client";

import { motion } from "motion/react";
import { Icon } from "@/components/ui/icon";
import type { Id } from "@/domain/common";
import type { ChoiceAvailability } from "@/engine/choices";
import type { Choice } from "@/engine/narrative/types";
import { cn } from "@/lib/cn";

interface ChoiceListProps {
  prompt: string;
  choices: { choice: Choice; availability: ChoiceAvailability }[];
  onChoose: (id: Id) => void;
  busy?: boolean;
}

const unavailableHints: Record<Exclude<ChoiceAvailability, "available">, string> = {
  locked: "Choix verrouillé",
  closed: "Cette possibilité est fermée",
  requires_payment: "Choix premium indisponible",
};

export function ChoiceList({ prompt, choices, onChoose, busy = false }: ChoiceListProps) {
  return (
    <div data-slot="choices" role="group" aria-label={prompt} aria-busy={busy || undefined} className="max-h-[70dvh] overflow-y-auto rounded-3xl bg-ink-950/60 p-4 backdrop-blur-md md:p-6">
      <p className="mb-4 text-center font-display text-xl md:text-2xl">{prompt}</p>
      <ul className="flex flex-col gap-3">
        {choices.map(({ choice, availability }, i) => (
          <motion.li key={choice.id} initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + i * 0.1 }}>
            <button
              type="button"
              disabled={busy || availability !== "available"}
              onClick={() => onChoose(choice.id)}
              className="group flex min-h-14 w-full items-center gap-4 rounded-2xl border border-ember-400/30 bg-ink-800/90 px-5 py-3.5 text-left font-semibold transition hover:border-ember-400 hover:bg-ink-700 active:scale-[0.98] disabled:opacity-50"
            >
              <span
                className={cn(
                  "size-2.5 shrink-0 rotate-45 border-2 transition",
                  choice.important ? "border-gold-400 bg-gold-400" : "border-ember-400 group-hover:bg-ember-400",
                )}
                aria-hidden="true"
              />
              <span className="flex-1">
                {choice.label}
                {choice.important && <span className="sr-only"> (choix important)</span>}
                {availability !== "available" && (
                  <span className="mt-0.5 block text-xs font-normal text-cream-300">{choice.lockedHint ?? unavailableHints[availability]}</span>
                )}
              </span>
              {availability !== "available" && <Icon name={availability === "requires_payment" ? "diamond" : "lock"} className="size-4" />}
            </button>
          </motion.li>
        ))}
      </ul>
    </div>
  );
}
