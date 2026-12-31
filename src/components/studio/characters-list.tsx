"use client";

import Link from "next/link";
import { useState } from "react";
import { CharacterPortrait } from "@/components/stories/story-details";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { studioRoutes } from "@/config/site";
import { toCharacter } from "@/studio/model";
import { useListing, useStudio } from "./context";
import { useStoryActions } from "./story-actions";
import { Btn, Header, Loaded, matches, SearchInput, Select, StatusBadge } from "./ui";

export function CharactersList() {
  const { wardrobe } = useStudio();
  const resource = useListing();
  const actions = useStoryActions(resource.reload);
  const [query, setQuery] = useState("");
  const [storyId, setStoryId] = useState("");

  return (
    <>
      <Header title="Personnages" description="Les personnages sont rattachés à une histoire." />
      <Loaded resource={resource}>
        {({ stories }) => {
          const groups = stories
            .filter((s) => !storyId || s.id === storyId)
            .map((s) => ({ story: s, characters: s.characters.filter((c) => matches(query, c.name, c.role, s.title)) }))
            .filter((g) => g.characters.length > 0 || (!query && !g.story.bundled));
          return (
            <>
              <div className="mb-6 flex flex-wrap gap-2">
                <SearchInput label="Rechercher un personnage" value={query} onValue={setQuery} />
                <div className="w-full sm:w-64"><Select aria-label="Histoire" value={storyId} onValue={setStoryId} options={[{ value: "", label: "Toutes les histoires" }, ...stories.map((s) => ({ value: s.id, label: s.title }))]} /></div>
              </div>
              {groups.length === 0 && <EmptyState icon="users" title="Aucun personnage" description="Aucun personnage ne correspond à votre recherche." />}
              <div className="flex flex-col gap-8">
                {groups.map(({ story, characters }) => (
                  <section key={story.id}>
                    <div className="mb-3 flex flex-wrap items-center gap-3">
                      <h2 className="font-display text-xl">{story.title}</h2>
                      <StatusBadge status={story.editorialStatus} />
                      <div className="ml-auto">
                        {story.bundled ? (
                          <Btn icon="download" disabled={actions.busy} onClick={() => void actions.importStories([story.id], studioRoutes.story(story.id, { onglet: "personnages" }))}>Reprendre pour modifier</Btn>
                        ) : (
                          <ButtonLink size="sm" variant="secondary" href={studioRoutes.story(story.id, { onglet: "personnages" })}>Gérer les personnages</ButtonLink>
                        )}
                      </div>
                    </div>
                    {characters.length === 0 && <p className="text-sm text-cream-400">Aucun personnage dans cette histoire.</p>}
                    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                      {characters.map((c) => {
                        const body = (
                          <>
                            <div className="w-16 shrink-0 overflow-hidden rounded-xl bg-ink-800"><CharacterPortrait character={toCharacter(c)} catalog={wardrobe} /></div>
                            <div className="min-w-0">
                              <p className="truncate font-semibold">{c.name}{c.age !== null && <span className="ml-1.5 text-xs font-normal text-cream-400">{c.age} ans</span>}</p>
                              <p className="truncate text-xs text-ember-300">{c.role || "Rôle à définir"}</p>
                              {c.isPlayable && <Badge className="mt-1">Jouable</Badge>}
                            </div>
                          </>
                        );
                        const cls = "flex items-center gap-3 rounded-2xl border border-white/[0.07] bg-ink-900 p-3";
                        return (
                          <li key={c.id}>
                            {story.bundled ? <div className={cls}>{body}</div> : <Link href={studioRoutes.story(story.id, { onglet: "personnages", perso: c.id })} className={`${cls} transition hover:border-ember-400/40`}>{body}</Link>}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))}
              </div>
            </>
          );
        }}
      </Loaded>
    </>
  );
}
