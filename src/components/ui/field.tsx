"use client";

import { useId, useState, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/cn";

const inputClass =
  "h-13 w-full rounded-2xl border border-white/10 bg-ink-950/60 px-4 text-base placeholder:text-cream-400 focus:border-ember-400/60 focus:outline-none disabled:opacity-60";

type FieldProps = ComponentProps<"input"> & { label: string; hint?: string };

export function Field({ label, hint, className, type, ...props }: FieldProps) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const isPassword = type === "password";
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-cream-100">{label}</label>
      <div className="relative">
        <input id={id} type={isPassword && visible ? "text" : type} aria-describedby={hint ? `${id}-hint` : undefined} className={cn(inputClass, isPassword && "pr-24")} {...props} />
        {isPassword && (
          <button type="button" onClick={() => setVisible((v) => !v)} aria-pressed={visible} aria-label="Afficher le mot de passe" className="absolute inset-y-0 right-2 my-auto h-10 rounded-full px-3 text-xs font-semibold text-cream-300 hover:text-cream-50">
            {visible ? "Masquer" : "Afficher"}
          </button>
        )}
      </div>
      {hint && <p id={`${id}-hint`} className="mt-1.5 text-xs text-cream-400">{hint}</p>}
    </div>
  );
}

export function FormMessage({ tone = "error", children }: { tone?: "error" | "success"; children: ReactNode }) {
  return (
    <p role={tone === "error" ? "alert" : "status"} className={cn("rounded-2xl border px-4 py-3 text-sm leading-relaxed", tone === "error" ? "border-ember-600/50 bg-ember-600/10 text-ember-300" : "border-malachite-400/30 bg-malachite-400/10 text-malachite-300")}>
      {children}
    </p>
  );
}
