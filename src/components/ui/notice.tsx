import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Icon } from "./icon";

/** Signale honnêtement un contenu de démonstration ou une fonction à venir. */
export function Notice({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cn("flex items-start gap-3 rounded-2xl border border-gold-400/20 bg-gold-400/[0.06] px-4 py-3 text-sm leading-relaxed text-cream-300", className)}>
      <Icon name="info" className="mt-0.5 size-4 shrink-0 text-gold-400" />
      <span>{children}</span>
    </p>
  );
}
