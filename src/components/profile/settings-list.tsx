"use client";

import type { ReactNode } from "react";
import { usePreferences } from "@/components/providers/preferences-provider";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";

function SettingRow({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <li className="flex items-center justify-between gap-4 p-5">
      <div>
        <p className="font-semibold">{title}</p>
        <p className="mt-0.5 text-sm text-cream-400">{description}</p>
      </div>
      {children}
    </li>
  );
}

const upcoming = [
  { title: "Vitesse du texte", description: "Rythme d'affichage des dialogues." },
  { title: "Musique et effets sonores", description: "Ambiance audio pendant la lecture." },
  { title: "Notifications", description: "Alertes lors de la sortie d'un chapitre." },
];

export function SettingsList() {
  const { reduceMotion, setReduceMotion } = usePreferences();
  return (
    <ul className="divide-y divide-white/5 rounded-3xl border border-white/5 bg-ink-900">
      <SettingRow title="Réduire les animations" description="Limite les mouvements de l'interface sur cet appareil.">
        <button
          type="button"
          role="switch"
          aria-checked={reduceMotion}
          aria-label="Réduire les animations"
          onClick={() => setReduceMotion(!reduceMotion)}
          className={cn("relative h-7 w-12 shrink-0 rounded-full transition-colors", reduceMotion ? "bg-ember-500" : "bg-ink-600")}
        >
          <span className={cn("absolute top-1 left-1 size-5 rounded-full bg-cream-50 transition-transform", reduceMotion && "translate-x-5")} />
        </button>
      </SettingRow>
      <SettingRow title="Langue" description="Langue de l'interface et des histoires.">
        <span className="text-sm text-cream-300">Français</span>
      </SettingRow>
      {upcoming.map((setting) => (
        <SettingRow key={setting.title} {...setting}>
          <Badge tone="soon">Bientôt</Badge>
        </SettingRow>
      ))}
    </ul>
  );
}
