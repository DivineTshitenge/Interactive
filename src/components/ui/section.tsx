import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Icon } from "./icon";

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={cn("flex items-center gap-2 text-xs font-bold tracking-[0.2em] text-ember-300 uppercase", className)}>
      <span className="size-1.5 rotate-45 bg-ember-400" aria-hidden="true" />
      {children}
    </p>
  );
}

export function PageHeader({ eyebrow, title, description, children }: { eyebrow?: string; title: string; description?: string; children?: ReactNode }) {
  return (
    <header className="flex flex-col gap-4 pt-8 pb-6 md:flex-row md:items-end md:justify-between md:pt-14 md:pb-10">
      <div>
        {eyebrow && <Eyebrow className="mb-3">{eyebrow}</Eyebrow>}
        <h1 className="font-display text-4xl leading-tight font-medium tracking-tight md:text-5xl">{title}</h1>
        {description && <p className="mt-3 max-w-xl leading-relaxed text-cream-300">{description}</p>}
      </div>
      {children}
    </header>
  );
}

interface SectionProps {
  title: string;
  description?: string;
  action?: { href: string; label: string };
  children: ReactNode;
  className?: string;
}

export function Section({ title, description, action, children, className }: SectionProps) {
  return (
    <section className={cn("mt-12 md:mt-16", className)}>
      <div className="mb-5 flex items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-medium tracking-tight md:text-3xl">{title}</h2>
          {description && <p className="mt-1 text-sm text-cream-400">{description}</p>}
        </div>
        {action && (
          <Link href={action.href} className="flex shrink-0 items-center gap-1 py-1 text-sm font-semibold text-ember-300 hover:text-gold-300">
            {action.label}
            <Icon name="chevronRight" className="size-4" />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}
