import type { ReactNode } from "react";
import { Icon, type IconName } from "./icon";

interface EmptyStateProps {
  icon: IconName;
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="kuba-pattern flex flex-col items-center rounded-3xl border border-dashed border-white/15 bg-ink-900/60 px-6 py-12 text-center">
      <span className="mb-4 grid size-14 place-items-center rounded-2xl bg-ink-700 text-ember-300">
        <Icon name={icon} className="size-6" />
      </span>
      <h3 className="font-display text-xl">{title}</h3>
      <p className="mt-2 max-w-sm text-sm leading-relaxed text-cream-400">{description}</p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
