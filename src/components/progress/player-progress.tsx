"use client";

import { ProgressCard } from "@/components/library/progress-card";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { routes } from "@/config/site";
import type { StorySummary } from "@/domain/story";
import { computePlayerStats } from "@/engine/progression";
import { useProgress } from "./use-progress";

export function StartedStories({ stories }: { stories: StorySummary[] }) {
  const { loaded, records, failed, store } = useProgress();
  const started = records.flatMap(({ progress }) => {
    const story = stories.find((s) => s.id === progress.storyId);
    return story ? [{ story, progress }] : [];
  });

  if (!loaded) return <div className="h-40 animate-pulse rounded-3xl bg-ink-900" aria-busy="true" aria-label="Chargement de la progression" />;
  if (failed && started.length === 0) {
    return <EmptyState icon="refresh" title="Sauvegardes indisponibles" description="Impossible de joindre le serveur. Vos parties sont toujours sur votre compte." action={<Button onClick={() => void store?.refresh()}>Réessayer</Button>} />;
  }
  if (started.length === 0) {
    return <EmptyState icon="play" title="Aucune lecture en cours" description="Les histoires que vous commencerez apparaîtront ici, avec votre avancement." action={<ButtonLink href={routes.stories}>Parcourir le catalogue</ButtonLink>} />;
  }
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {started.map((entry) => <ProgressCard key={entry.story.id} {...entry} />)}
    </div>
  );
}

export function PlayerStatsGrid() {
  const { loaded, records, failed } = useProgress();
  const stats = computePlayerStats(records.map((r) => r.progress));
  const items = [
    { label: "Histoires commencées", value: stats.storiesStarted },
    { label: "Chapitres terminés", value: stats.chaptersCompleted },
    { label: "Choix effectués", value: stats.choicesMade },
  ];
  return (
    <dl className="grid grid-cols-3 gap-3">
      {items.map((stat) => (
        <div key={stat.label} className="flex flex-col-reverse justify-end gap-1 rounded-2xl border border-white/5 bg-ink-900 p-4 md:p-6">
          <dt className="text-xs text-cream-400 md:text-sm">{stat.label}</dt>
          <dd className="font-display text-3xl text-ember-300 md:text-4xl">{loaded && !failed ? stat.value : "–"}</dd>
        </div>
      ))}
    </dl>
  );
}
