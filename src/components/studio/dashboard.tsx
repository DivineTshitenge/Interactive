"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { useCallback } from "react";
import { AssetImage } from "@/components/ui/asset-image";
import { ButtonLink } from "@/components/ui/button";
import { Icon, type IconName } from "@/components/ui/icon";
import { Notice } from "@/components/ui/notice";
import { ProgressBar } from "@/components/ui/progress-bar";
import { studioRoutes } from "@/config/site";
import type { ActivityEntry } from "@/data/supabase/studio-repository";
import { formatDateTime, pluralize } from "@/lib/format";
import { listAll, useStudio } from "./context";
import { Header, Loaded, Panel, StatusBadge, useResource } from "./ui";

const actions: Record<string, string> = {
  created: "Création",
  updated: "Modification",
  deleted: "Suppression",
  published: "Publication",
  republished: "Mise à jour publiée",
  unpublished: "Retrait du catalogue",
  in_review: "Passage en révision",
  draft: "Retour en brouillon",
  imported: "Reprise dans le Studio",
};
const entities: Record<ActivityEntry["entityType"], { label: string; icon: IconName }> = {
  story: { label: "Histoire", icon: "stories" },
  category: { label: "Catégorie", icon: "tag" },
  media: { label: "Média", icon: "image" },
};

const shortcuts: { href: string; label: string; icon: IconName }[] = [
  { href: studioRoutes.newStory, label: "Nouvelle histoire", icon: "plus" },
  { href: studioRoutes.stories, label: "Gérer les histoires", icon: "stories" },
  { href: studioRoutes.characters, label: "Personnages", icon: "users" },
  { href: studioRoutes.media, label: "Importer des médias", icon: "upload" },
  { href: studioRoutes.categories, label: "Catégories", icon: "tag" },
];

export function Dashboard() {
  const { studio, bundled } = useStudio();
  const resource = useResource(useCallback(async () => {
    const [board, listing] = await Promise.all([studio.dashboard(), studio.listStories()]);
    return { board, stories: listAll(listing, bundled) };
  }, [studio, bundled]));

  return (
    <>
      <Header title="Tableau de bord" description="Vue d'ensemble de la plateforme.">
        <ButtonLink href={studioRoutes.newStory} size="sm"><Icon name="plus" className="size-4" /> Nouvelle histoire</ButtonLink>
      </Header>
      <Loaded resource={resource}>
        {({ board, stories }) => {
          const pending = stories.filter((s) => s.bundled);
          const sum = (f: (s: (typeof pending)[number]) => number) => pending.reduce((n, s) => n + f(s), 0);
          const total = board.stories + pending.length;
          const stats: { label: string; value: number; icon: IconName; note?: string }[] = [
            { label: "Histoires", value: total, icon: "stories" },
            { label: "Chapitres", value: board.chapters + sum((s) => s.chapterCount), icon: "journal" },
            { label: "Personnages", value: board.characters + sum((s) => s.characters.length), icon: "users" },
            { label: "Joueurs", value: board.players, icon: "user", note: `${board.activePlayers} actif(s) sur 7 jours · ${pluralize(board.guestPlayers, "invité")}` },
          ];
          const groups = [
            { label: "Publiées", value: board.byStatus.published + pending.length, href: `${studioRoutes.stories}?statut=published`, color: "bg-malachite-400" },
            { label: "En brouillon", value: board.byStatus.draft, href: `${studioRoutes.stories}?statut=draft`, color: "bg-cream-400" },
            { label: "En révision", value: board.byStatus.in_review, href: `${studioRoutes.stories}?statut=in_review`, color: "bg-gold-400" },
            { label: "En préparation (annoncées « Bientôt »)", value: stories.filter((s) => s.releaseStatus === "upcoming").length, href: `${studioRoutes.stories}?statut=upcoming`, color: "bg-lagoon-400" },
          ];
          const popular = Object.entries(board.playersByStory)
            .flatMap(([id, n]) => {
              const story = stories.find((s) => s.id === id);
              return story ? [{ story, n }] : [];
            })
            .sort((a, b) => b.n - a.n)
            .slice(0, 5);
          const recent = stories.filter((s) => !s.bundled).slice(0, 5);

          return (
            <div className="flex flex-col gap-5">
              {pending.length > 0 && (
                <Notice>
                  {pluralize(pending.length, "histoire embarquée", "histoires embarquées")} dans l&apos;application {pending.length > 1 ? "sont comptées" : "est comptée"} ici.{" "}
                  <Link href={studioRoutes.stories} className="font-semibold text-ember-300 underline">Reprenez-les dans le Studio</Link> pour les modifier.
                </Notice>
              )}
              <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                {stats.map((s, i) => (
                  <motion.div key={s.label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} className="rounded-2xl border border-white/[0.07] bg-ink-900 p-4 md:p-5">
                    <dt className="flex items-center gap-2 text-sm text-cream-400"><Icon name={s.icon} className="size-4 text-ember-300" />{s.label}</dt>
                    <dd className="mt-2 font-display text-4xl tabular-nums">{s.value}</dd>
                    {s.note && <dd className="mt-1 text-xs text-cream-400">{s.note}</dd>}
                  </motion.div>
                ))}
              </dl>

              <nav aria-label="Accès rapide" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
                {shortcuts.map((s) => (
                  <Link key={s.href} href={s.href} className="flex min-h-14 items-center gap-3 rounded-xl border border-white/[0.07] bg-ink-800/60 px-4 text-sm font-semibold transition hover:border-ember-400/40 hover:bg-ink-800">
                    <Icon name={s.icon} className="size-5 shrink-0 text-ember-300" /> {s.label}
                  </Link>
                ))}
              </nav>

              <div className="grid gap-5 xl:grid-cols-2">
                <div className="flex flex-col gap-5">
                  <Panel title="État du catalogue">
                    <ul className="flex flex-col">
                      {groups.map((g) => (
                        <li key={g.label}>
                          <Link href={g.href} className="flex min-h-11 items-center gap-3 rounded-lg px-2 text-sm hover:bg-white/5">
                            <span className={`size-2.5 rounded-full ${g.color}`} aria-hidden="true" />
                            <span className="flex-1">{g.label}</span>
                            <span className="font-semibold tabular-nums">{g.value}</span>
                            <Icon name="chevronRight" className="size-4 text-cream-400" />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </Panel>
                  <Panel title="Modifiées récemment">
                    {recent.length === 0 && <p className="text-sm text-cream-400">Aucune histoire dans le Studio pour l&apos;instant.</p>}
                    <ul className="flex flex-col gap-1">
                      {recent.map((s) => (
                        <li key={s.id}>
                          <Link href={studioRoutes.story(s.id)} className="flex items-center gap-3 rounded-lg p-2 hover:bg-white/5">
                            <span className="relative h-12 w-9 shrink-0 overflow-hidden rounded-md"><AssetImage asset={s.coverAsset} sizes="40px" /></span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-semibold">{s.title}</span>
                              <span className="block text-xs text-cream-400">{formatDateTime(s.updatedAt)}</span>
                            </span>
                            <StatusBadge status={s.editorialStatus} />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </Panel>
                  {popular.length > 0 && (
                    <Panel title="Histoires les plus jouées">
                      <ul className="flex flex-col gap-3">
                        {popular.map(({ story, n }) => (
                          <li key={story.id}>
                            <div className="mb-1.5 flex justify-between gap-3 text-sm"><span className="truncate">{story.title}</span><span className="shrink-0 text-cream-400">{pluralize(n, "joueur")}</span></div>
                            <ProgressBar value={n / popular[0].n} label={`${story.title} : ${n}`} />
                          </li>
                        ))}
                      </ul>
                    </Panel>
                  )}
                </div>

                <Panel title="Activité récente" className="self-start">
                  {board.activity.length === 0 && <p className="text-sm text-cream-400">Les actions réalisées dans le Studio apparaîtront ici.</p>}
                  <ol className="flex flex-col divide-y divide-white/5">
                    {board.activity.map((a) => {
                      const entity = entities[a.entityType];
                      const linkable = a.entityType === "story" && stories.some((s) => s.id === a.entityId && !s.bundled);
                      return (
                        <li key={a.id} className="flex gap-3 py-3">
                          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-ink-800 text-cream-300"><Icon name={entity.icon} className="size-4" /></span>
                          <div className="min-w-0 text-sm">
                            <p>
                              <span className="text-cream-300">{actions[a.action] ?? a.action} · {entity.label} </span>
                              {linkable ? <Link href={studioRoutes.story(a.entityId)} className="font-semibold hover:text-ember-300">{a.entityLabel}</Link> : <span className="font-semibold">{a.entityLabel}</span>}
                            </p>
                            <p className="text-xs text-cream-400">{a.actorName || "Compte supprimé"} · {formatDateTime(a.createdAt)}</p>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </Panel>
              </div>
            </div>
          );
        }}
      </Loaded>
    </>
  );
}
