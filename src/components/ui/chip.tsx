"use client";

import { motion } from "motion/react";
import { cn } from "@/lib/cn";

interface ChipGroupProps<T extends string> {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}

export function ChipGroup<T extends string>({ label, options, value, onChange, className }: ChipGroupProps<T>) {
  return (
    <div role="group" aria-label={label} className={cn("no-scrollbar flex gap-2 overflow-x-auto", className)}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cn(
              "relative min-h-10 shrink-0 rounded-full px-4 text-sm font-semibold transition-colors",
              active ? "text-ink-950" : "bg-white/[0.06] text-cream-300 hover:bg-white/10 hover:text-cream-50",
            )}
          >
            {active && (
              <motion.span layoutId={`chip-${label}`} className="absolute inset-0 rounded-full bg-cream-50" transition={{ type: "spring", bounce: 0.15, duration: 0.45 }} />
            )}
            <span className="relative">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
