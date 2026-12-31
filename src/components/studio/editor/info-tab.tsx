"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/ui/icon";
import { storyStatusLabels } from "@/config/labels";
import { studioRoutes } from "@/config/site";
import type { StoryStatus } from "@/domain/story";
import { cn } from "@/lib/cn";
import { INTERNAL_NOTES } from "@/studio/model";
import { useStudio } from "../context";
import { AssetField } from "../media";
import { Btn, Check, IconBtn, inputClass, Labeled, NumberInput, optionsOf, Panel, SelectInput, TextArea, TextInput } from "../ui";
import { useEditor } from "./editor-context";

const KNOWN = ["author", "audience", INTERNAL_NOTES];

function TagsInput({ tags, onChange }: { tags: string[]; onChange: (t: string[]) => void }) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const next = [...new Set([...tags, ...draft.split(",").map((t) => t.trim().slice(0, 40)).filter(Boolean)])].slice(0, 20);
    if (next.length !== tags.length) onChange(next);
    setDraft("");
  };
  return (
    <Labeled label="Mots-clés" hint="Entrée ou virgule pour ajouter.">
      {(id) => (
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-white/10 bg-ink-950/70 p-1.5">
          {tags.map((t) => (
            <span key={t} className="flex items-center gap-1 rounded-full bg-white/10 py-1 pr-1 pl-3 text-xs">
              {t}
              <button type="button" aria-label={`Retirer ${t}`} onClick={() => onChange(tags.filter((x) => x !== t))} className="grid size-5 place-items-center rounded-full hover:bg-white/15"><Icon name="close" className="size-3" /></button>
            </span>
          ))}
          <input id={id} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={add} className="h-7 min-w-24 flex-1 bg-transparent px-1.5 text-sm focus:outline-none"
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add(); } }} />
        </div>
      )}
    </Labeled>
  );
}

export function InfoTab() {
  const { doc, patch, patchRules, update } = useEditor();
  const { categories } = useStudio();
  const [newKey, setNewKey] = useState("");
  const cats = categories.data ?? [];
  const [genre = "", ...others] = doc.categoryIds;
  const total = doc.chapters.reduce((n, c) => n + c.durationMinutes, 0);

  const setMeta = (key: string, value: string | null) =>
    update((d) => {
      const metadata = { ...d.metadata };
      if (value === null) delete metadata[key];
      else metadata[key] = value;
      return { ...d, metadata };
    });
  const custom = Object.entries(doc.metadata).filter(([k]) => !KNOWN.includes(k));
  const addMeta = () => {
    const key = newKey.trim();
    if (key && !KNOWN.includes(key) && !(key in doc.metadata)) setMeta(key, "");
    setNewKey("");
  };

  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_22rem]">
      <div className="flex min-w-0 flex-col gap-5">
        <Panel title="Présentation">
          <div className="grid gap-4 md:grid-cols-2">
            <TextInput label="Titre" value={doc.title} maxLength={120} onValue={(title) => patch({ title })} />
            <TextInput label="Adresse (slug)" value={doc.slug} maxLength={80} disabled={!!doc.publishedAt} onValue={(slug) => patch({ slug: slug.toLowerCase() })}
              hint={doc.publishedAt ? "Verrouillée depuis la première publication." : "Minuscules, chiffres et tirets."} />
            <TextInput className="md:col-span-2" label="Accroche" value={doc.tagline} maxLength={240} onValue={(tagline) => patch({ tagline })} />
            <TextArea className="md:col-span-2" label="Synopsis" rows={6} value={doc.synopsis} maxLength={5000} onValue={(synopsis) => patch({ synopsis })} />
            <TextInput label="Ville" value={doc.city} maxLength={80} onValue={(city) => patch({ city })} />
            <TextInput label="Quartier (facultatif)" value={doc.district} maxLength={80} onValue={(district) => patch({ district })} />
          </div>
        </Panel>

        <Panel title="Classement">
          <div className="grid gap-4 md:grid-cols-3">
            <SelectInput label="Genre principal" value={genre} options={[{ value: "", label: "Choisir…" }, ...cats.map((c) => ({ value: c.id, label: c.label }))]}
              onValue={(v) => patch({ categoryIds: v ? [v, ...others.filter((o) => o !== v)] : others })} />
            <SelectInput label="Avancement" value={doc.releaseStatus} options={optionsOf(storyStatusLabels)} onValue={(v) => patch({ releaseStatus: v as StoryStatus })} />
            <NumberInput label="Durée estimée (min)" optional min={1} max={10000} value={doc.estimatedMinutes} placeholder={total ? String(total) : ""}
              hint={total ? `Total des chapitres : ${total} min` : undefined} onValue={(v) => patch({ estimatedMinutes: v ?? null })} />
          </div>
          <fieldset className="mt-4">
            <legend className="mb-1.5 text-xs font-semibold text-cream-300">Catégories secondaires</legend>
            <div className="flex flex-wrap gap-2">
              {cats.filter((c) => c.id !== genre).map((c) => {
                const on = others.includes(c.id);
                return (
                  <button key={c.id} type="button" aria-pressed={on} disabled={!genre}
                    onClick={() => patch({ categoryIds: on ? doc.categoryIds.filter((x) => x !== c.id) : [...doc.categoryIds, c.id] })}
                    className={cn("min-h-9 rounded-full px-3.5 text-sm font-semibold transition disabled:opacity-40", on ? "bg-cream-50 text-ink-950" : "bg-white/[0.06] text-cream-300 hover:bg-white/10")}>
                    {c.label}
                  </button>
                );
              })}
              <Link href={studioRoutes.categories} className="flex min-h-9 items-center px-2 text-sm text-ember-300 hover:underline">Gérer les catégories</Link>
            </div>
          </fieldset>
          <div className="mt-4"><TagsInput tags={doc.tags} onChange={(tags) => patch({ tags })} /></div>
        </Panel>

        <Panel title="Métadonnées">
          <div className="grid gap-4 md:grid-cols-2">
            <TextInput label="Auteur" value={doc.metadata.author ?? ""} maxLength={120} onValue={(v) => setMeta("author", v || null)} />
            <TextInput label="Public visé" placeholder="Tout public, 16+…" value={doc.metadata.audience ?? ""} maxLength={60} onValue={(v) => setMeta("audience", v || null)} />
          </div>
          <ul className="mt-4 flex flex-col gap-2">
            {custom.map(([k, v]) => (
              <li key={k} className="flex items-center gap-2">
                <span className="w-36 shrink-0 truncate text-sm text-cream-300">{k}</span>
                <input aria-label={k} className={inputClass} value={v} maxLength={500} onChange={(e) => setMeta(k, e.target.value)} />
                <IconBtn icon="trash" danger label={`Retirer ${k}`} onClick={() => setMeta(k, null)} />
              </li>
            ))}
          </ul>
          <form className="mt-3 flex max-w-md gap-2" onSubmit={(e) => { e.preventDefault(); addMeta(); }}>
            <input aria-label="Nom du champ" placeholder="Nom d'un champ libre" className={inputClass} value={newKey} maxLength={40} onChange={(e) => setNewKey(e.target.value)} />
            <Btn type="submit" icon="plus" disabled={!newKey.trim()}>Ajouter</Btn>
          </form>
          <TextArea className="mt-4" label="Notes internes" hint="Visibles uniquement dans le Studio." value={doc.metadata[INTERNAL_NOTES] ?? ""} maxLength={5000} onValue={(v) => setMeta(INTERNAL_NOTES, v || null)} />
        </Panel>
      </div>

      <div className="flex min-w-0 flex-col gap-5">
        <Panel title="Visuels">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">
            <AssetField label="Couverture" hint="Format portrait 3:4." category="covers" aspect="mx-auto aspect-[3/4] max-w-56" value={doc.coverAsset} onChange={(coverAsset) => patch({ coverAsset })} />
            <div className="flex flex-col gap-4">
              <AssetField label="Bannière" hint="Format large 21:9. Par défaut : la couverture." category="covers" aspect="aspect-[21/9]" value={doc.bannerAsset} onChange={(bannerAsset) => patch({ bannerAsset })} />
              <AssetField label="Décor par défaut" hint="Par défaut : la bannière." category="backgrounds" value={doc.backdropAsset} onChange={(backdropAsset) => patch({ backdropAsset })} />
              <Labeled label="Couleur d'ambiance">
                {(id) => (
                  <div className="flex items-center gap-3">
                    <input id={id} type="color" value={doc.accentColor} onChange={(e) => patch({ accentColor: e.target.value })} className="h-10 w-16 cursor-pointer rounded-lg bg-transparent" />
                    <span className="text-sm text-cream-400 tabular-nums">{doc.accentColor}</span>
                  </div>
                )}
              </Labeled>
            </div>
          </div>
        </Panel>
        <Panel title="Personnage du joueur" description="Le nom du compte n'est pas utilisé. Le joueur pourra garder ou remplacer le nom proposé.">
          <Check label="Le joueur peut choisir le nom" checked={doc.rules.playerSetup?.renamePlayer !== false} onChange={(renamePlayer) => patchRules(() => ({ playerSetup: { ...doc.rules.playerSetup, renamePlayer } }))} />
          <TextInput label="Nom proposé" value={doc.rules.playerSetup?.defaultPlayerName ?? ""} maxLength={40} onValue={(defaultPlayerName) => patchRules(() => ({ playerSetup: { ...doc.rules.playerSetup, defaultPlayerName } }))} />
          <SelectInput label="Tenue au début" value={doc.rules.playerSetup?.outfitMode ?? "none"} options={[{ value: "none", label: "Tenue du personnage" }, { value: "presets", label: "Tenues proposées" }, { value: "compose", label: "Composer la tenue" }]}
            onValue={(outfitMode) => patchRules(() => ({ playerSetup: { ...doc.rules.playerSetup, outfitMode: outfitMode as "none" | "presets" | "compose" } }))} />
          {(doc.rules.playerSetup?.outfitMode === "presets" || doc.rules.playerSetup?.outfitMode === "compose") && (
            <Btn className="mt-3" onClick={() => {
              const hero = doc.characters.find((c) => c.isPlayable) ?? doc.characters[0];
              if (!hero) return;
              const presets = [...(doc.rules.playerSetup?.presets ?? []), { id: `tenue-${(doc.rules.playerSetup?.presets?.length ?? 0) + 1}`, name: `Tenue ${(doc.rules.playerSetup?.presets?.length ?? 0) + 1}`, appearance: hero.appearance }];
              patchRules(() => ({ playerSetup: { ...doc.rules.playerSetup, presets } }));
            }}>Proposer la tenue actuelle du personnage</Btn>
          )}
          <ul className="mt-2 text-xs text-cream-400">{(doc.rules.playerSetup?.presets ?? []).map((p) => <li key={p.id}>{p.name}</li>)}</ul>
          <p className="mt-2 text-xs text-cream-400">Dans les dialogues, écrivez {"{player_name}"} pour insérer le nom choisi.</p>
        </Panel>
        <Panel title="Mise en avant">
          <Check label="À la une" hint="Carrousel de l'accueil." checked={doc.isFeatured} onChange={(isFeatured) => patch({ isFeatured })} />
          <Check label="Recommandée" checked={doc.isRecommended} onChange={(isRecommended) => patch({ isRecommended })} />
          <Check label="Contenu de démonstration" hint="Affiche la mention « Extrait démo »." checked={doc.isDemo} onChange={(isDemo) => patch({ isDemo })} />
        </Panel>
      </div>
    </div>
  );
}
