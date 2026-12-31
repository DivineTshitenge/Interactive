import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

type Tone = "neutral" | "accent" | "soon";

const tones: Record<Tone, string> = {
  neutral: "bg-white/10 text-cream-100",
  accent: "bg-ember text-ink-950",
  soon: "border border-gold-400/40 bg-gold-400/10 text-gold-300",
};

export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold tracking-wide uppercase", tones[tone], className)}>
      {children}
    </span>
  );
}
