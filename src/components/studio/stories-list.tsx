"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AssetImage } from "@/components/ui/asset-image";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { FormMessage } from "@/components/ui/field";
import { editorialStatusLabels, storyStatusLabels } from "@/config/labels";
import { studioRoutes } from "@/config/site";
import { describeStudioError } from "@/data/supabase/studio-repository";
import { formatDate, formatDateTime, pluralize } from "@/lib/format";
import { createStory } from "@/studio/model";
import { takenSlugs, useListing, useStudio } from "./context";
import { useStoryActions } from "./story-actions";
import { Btn, Header, IconBtn, Loaded, matches, Modal, optionsOf, SearchInput, Select, StatusBadge, TextInput } from "./ui";

function CreateStory({ taken, onClose }: { taken: string[]; onClose: () => void }) {
  const { studio } = useStudio();
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || busy) return;
    setBusy(true);
    try {
      const doc = await studio.createStory(createStory(title, taken));
      router.push(studioRoutes.story(doc.id));
    } catch (err) {
      setError(describeStudioError(err));
      setBusy(false);
    }
  }

  return (
    <Modal title="Nouvelle histoire" onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <TextInput label="Titre" value={title} onValue={setTitle} maxLength={120} required autoFocus hint="L'histoire est créée en brouillon, invisible des joueurs." />
        {error && <FormMessage>{error}</FormMessage>}
        <div className="flex justify-end gap-2">
          <Btn variant="ghost" onClick={onClose}>Annuler</Btn>
          <Btn type="submit" variant="primary" disabled={!title.trim() || busy}>{busy ? "Création…" : "Créer l'histoire"}</Btn>
        </div>
      </form>
    </Modal>
  );
}

export function StoriesList() {
  const params = useSearchParams();
  const router = useRouter();
  const { bundled, categories } = useStudio();
  const resource = useListing();
  const actions = useStoryActions(resource.reload);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState(params.get("statut") ?? "");
  const [category, setCategory] = useState("");
  const [creating, setCreating] = useState(params.get("nouvelle") === "1");
  const cats = categories.data ?? [];

  return (
    <>
      <Header title="Histoires" description="Créez, modifiez et publiez les histoires de la plateforme.">
        <Btn variant="primary" icon="plus" onClick={() => setCreating(true)}>Nouvelle histoire</Btn>
      </Header>
      <Loaded resource={resource}>
        {({ listing, stories }) => {
          const pending = stories.filter((s) => s.bundled);
          const shown = stories.filter((s) =>
            matches(query, s.title, s.tagline, s.city) &&
            (!status || (status === "upcoming" ? s.releaseStatus === "upcoming" : s.editorialStatus === status)) &&
            (!category || s.categoryIds.includes(category)));
          return (
            <>
              <div className="mb-5 flex flex-wrap gap-2">
                <SearchInput label="Rechercher une histoire" value={query} onValue={setQuery} />
                <div className="w-44"><Select aria-label="Statut" value={status} onValue={setStatus} options={[{ value: "", label: "Tous les statuts" }, ...optionsOf(editorialStatusLabels), { value: "upcoming", label: "En préparation" }]} /></div>
                <div className="w-44"><Select aria-label="Catégorie" value={category} onValue={setCategory} options={[{ value: "", label: "Toutes catégories" }, ...cats.map((c) => ({ value: c.id, label: c.label }))]} /></div>
                {pending.length > 1 && <Btn icon="download" disabled={actions.busy} onClick={() => void actions.importStories(pending.map((s) => s.id))}>Tout reprendre ({pending.length})</Btn>}
              </div>
              {shown.length === 0 ? (
                <EmptyState icon="stories" title="Aucune histoire" description="Aucune histoire ne correspond à ces critères." action={<Btn onClick={() => { setQuery(""); setStatus(""); setCategory(""); }}>Effacer les filtres</Btn>} />
              ) : (
                <ul className="flex flex-col gap-2">
                  {shown.map((s) => (
                    <li key={s.id} className="flex flex-wrap items-center gap-4 rounded-2xl border border-white/[0.07] bg-ink-900 p-3">
                      <div className="relative h-20 w-15 shrink-0 overflow-hidden rounded-lg"><AssetImage asset={s.coverAsset} sizes="60px" /></div>
                      <div className="min-w-48 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {s.bundled ? <span className="font-display text-lg">{s.title}</span> : <Link href={studioRoutes.story(s.id)} className="font-display text-lg hover:text-ember-300">{s.title}</Link>}
                          <StatusBadge status={s.editorialStatus} />
                          {s.bundled && <Badge>Embarquée</Badge>}
                          {s.editorialStatus === "published" && !s.bundled && s.publishedRevision !== s.revision && <span className="text-xs text-gold-300">Modifications non publiées</span>}
                        </div>
                        <p className="mt-1 text-sm text-cream-400">
                          {[s.categoryIds.map((id) => cats.find((c) => c.id === id)?.label).filter(Boolean).join(", "), storyStatusLabels[s.releaseStatus], pluralize(s.chapterCount, "chapitre"), pluralize(s.characters.length, "personnage")].filter(Boolean).join(" · ")}
                        </p>
                        <p className="mt-0.5 text-xs text-cream-400">{s.bundled ? `Publiée le ${formatDate(s.updatedAt)}` : `Modifiée le ${formatDateTime(s.updatedAt)}`}</p>
                      </div>
                      <div className="flex items-center gap-1">
                        {s.bundled ? (
                          <Btn icon="download" disabled={actions.busy} onClick={() => void actions.importStories([s.id], studioRoutes.story(s.id))}>Reprendre</Btn>
                        ) : (
                          <>
                            <IconBtn icon="pen" label={`Modifier ${s.title}`} onClick={() => router.push(studioRoutes.story(s.id))} />
                            <IconBtn icon="eye" label={`Prévisualiser ${s.title}`} onClick={() => router.push(studioRoutes.preview(s.id))} />
                          </>
                        )}
                        <IconBtn icon="copy" label={`Dupliquer ${s.title}`} disabled={actions.busy} onClick={() => void actions.duplicate(s.id, s.bundled)} />
                        {!s.bundled && <IconBtn icon="trash" danger label={`Supprimer ${s.title}`} disabled={actions.busy} onClick={() => void actions.remove(s)} />}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {creating && (
                <CreateStory
                  taken={takenSlugs(listing, bundled)}
                  onClose={() => {
                    setCreating(false);
                    if (params.get("nouvelle")) router.replace(studioRoutes.stories);
                  }}
                />
              )}
            </>
          );
        }}
      </Loaded>
    </>
  );
}
