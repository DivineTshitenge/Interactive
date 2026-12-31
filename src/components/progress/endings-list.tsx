import { Icon } from "@/components/ui/icon";
import { endingKindLabels } from "@/config/labels";
import type { Id } from "@/domain/common";
import type { Ending } from "@/engine/narrative/types";

export type EndingSummary = Pick<Ending, "id" | "title" | "kind">;

/** Fins d'une histoire. Les fins non obtenues restent masquées. */
export function EndingsList({ endings, reached }: { endings: EndingSummary[]; reached: Id[] }) {
  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {endings.map((ending) => {
        const found = reached.includes(ending.id);
        return (
          <li key={ending.id} className={`flex items-center gap-3 rounded-2xl border p-3.5 ${found ? "border-ember-400/30 bg-ink-800" : "border-white/5 bg-ink-900/60"}`}>
            <Icon name={found ? "flag" : "lock"} className={`size-4 shrink-0 ${found ? "text-ember-300" : "text-cream-400"}`} />
            <span className="min-w-0">
              <span className={`block text-sm font-semibold ${found ? "" : "text-cream-400"}`}>{found ? ending.title : "Fin à découvrir"}</span>
              <span className="block text-xs text-cream-400">{found ? endingKindLabels[ending.kind] : ending.kind === "secret" ? endingKindLabels.secret : "Non obtenue"}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
