"use client";

import { useState } from "react";
import { LayeredCharacter } from "@/components/character/layered-character";
import { LookPreview } from "@/components/character/look-preview";
import { StoredImage } from "@/components/ui/stored-image";
import { CharacterPortrait } from "@/components/stories/story-details";
import { EmptyState } from "@/components/ui/empty-state";
import type { MediaCategory } from "@/data/supabase/media-repository";
import type { CharacterVariant, CharacterVisuals } from "@/domain/story";
import { CHARACTER_CANVAS, composeLayers } from "@/engine/wardrobe/layers";
import { findLook, lookAsset } from "@/engine/wardrobe/looks";
import { equip, isCompatible, REQUIRED_SLOTS, unequip } from "@/engine/wardrobe/outfit";
import type { CharacterAppearance, CharacterLook, LayerDepth, Outfit, OutfitSlot } from "@/engine/wardrobe/types";
import { cn } from "@/lib/cn";
import { createCharacter, randomId, slugify, toCharacter, type StudioCharacter } from "@/studio/model";
import { move } from "@/studio/script";
import { useStudio } from "../context";
import { AssetField, MediaPicker } from "../media";
import { Btn, Check, IconBtn, inputClass, MoveButtons, NumberInput, optionsOf, Panel, Select, SelectInput, TextArea, TextInput, useFeedback } from "../ui";
import { useEditor, useGuardedDelete, withOptional } from "./editor-context";

const slotLabels: Record<OutfitSlot, string> = { outfit: "Tenue", shoes: "Chaussures", hair: "Coiffure", head: "Tête", neck: "Cou", hand: "Main", top: "Haut", bottom: "Bas", dress: "Robe", jacket: "Veste", bag: "Sac", glasses: "Lunettes" };
const customDepths: Partial<Record<LayerDepth, string>> = {
  clothing: "Vêtement", clothing_outer: "Veste", shoes: "Chaussures", hair_front: "Cheveux (avant)", hair_back: "Cheveux (arrière)",
  accessory_body: "Accessoire (corps)", accessory_head: "Accessoire (tête)",
};

function Variants({ title, category, list, onChange }: { title: string; category: MediaCategory; list: CharacterVariant[]; onChange: (l: CharacterVariant[]) => void }) {
  const [picking, setPicking] = useState(false);
  const { confirm } = useFeedback();
  const set = (id: string, p: Partial<CharacterVariant>) => onChange(list.map((v) => (v.id === id ? { ...v, ...p } : v)));
  return (
    <Panel title={title} action={<Btn icon="plus" onClick={() => setPicking(true)}>Ajouter</Btn>}>
      {list.length === 0 && <p className="text-sm text-cream-400">Aucune image. Ajoutez-en pour les choisir dans la mise en scène.</p>}
      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
        {list.map((v) => (
          <li key={v.id} className="flex flex-col gap-2">
            <AssetField label={v.label || "Sans nom"} category={category} aspect="aspect-[3/4]" required value={v.asset} onChange={(asset) => asset && set(v.id, { asset })} />
            <div className="flex items-center gap-1">
              <input aria-label="Nom de la variante" className={inputClass} value={v.label} maxLength={40} onChange={(e) => set(v.id, { label: e.target.value })} />
              <IconBtn icon="trash" danger label={`Supprimer ${v.label}`} onClick={async () => {
                if (await confirm({ title: "Supprimer cette variante ?", message: `« ${v.label} » ne sera plus proposée. Les scènes qui l'utilisent afficheront l'apparence par défaut.`, confirmLabel: "Supprimer" })) onChange(list.filter((x) => x.id !== v.id));
              }} />
            </div>
          </li>
        ))}
      </ul>
      {picking && <MediaPicker category={category} onClose={() => setPicking(false)} onPick={(asset, name) => onChange([...list, { id: `${slugify(name, 20) || "v"}-${randomId(4)}`, label: name.slice(0, 40), asset }])} />}
    </Panel>
  );
}

function WardrobePanel({ appearance, onChange }: { appearance: CharacterAppearance; onChange: (a: CharacterAppearance) => void }) {
  const { wardrobe, wardrobeLibrary } = useStudio();
  const { toast } = useFeedback();
  const [picking, setPicking] = useState<MediaCategory | null>(null);
  const [importingLook, setImportingLook] = useState(false);
  const [extraLooks, setExtraLooks] = useState<CharacterLook[]>([]);
  const [layersOpen, setLayersOpen] = useState(false);
  const { bodyId, outfit, customLayers = [] } = appearance;
  const layers = composeLayers(appearance, wardrobe.bodies, wardrobe.items);
  const looks = [...(wardrobe.looks ?? []), ...extraLooks.filter((look) => !(wardrobe.looks ?? []).some((known) => known.id === look.id))].filter((look) => !look.archived || look.id === appearance.lookId);
  const selectedLook = findLook(looks, appearance.lookId);
  const preview = selectedLook?.asset ?? appearance.baseAsset ?? wardrobe.baseAsset ?? lookAsset(appearance, looks, wardrobe.baseAsset);

  const chooseBody = (next: string) => {
    if (!next) return onChange({ bodyId: "", outfit: {} });
    const kept: Outfit = {};
    for (const slot of Object.keys(slotLabels) as OutfitSlot[]) {
      const current = wardrobe.items.find((i) => i.id === outfit[slot]);
      const item = current && isCompatible(current, next) ? current : REQUIRED_SLOTS.includes(slot) ? wardrobe.items.find((i) => i.slot === slot && isCompatible(i, next)) : undefined;
      if (item) kept[slot] = item.id;
    }
    onChange({ ...appearance, bodyId: next, outfit: kept });
  };
  const setCustom = (list: typeof customLayers) => onChange(withOptional(appearance, { customLayers: list }));

  return (
    <Panel title="Dressing" description="Importez un look déjà composé. L'illustration centrale montre le rendu dès que vous changez de look.">
      <div className="grid gap-5 lg:grid-cols-[16rem_1fr]">
        <div>
          {selectedLook || preview ? (
            <LookPreview asset={selectedLook?.asset ?? preview} label={selectedLook?.name ?? "Illustration de base"} />
          ) : layers.length ? (
            <div className="mx-auto w-40 rounded-xl bg-ink-800 p-2"><LayeredCharacter layers={layers} label="Aperçu de la tenue" /></div>
          ) : (
            <div className="grid aspect-[3/4] place-items-center rounded-2xl bg-ink-800 p-3 text-center text-xs text-cream-400">Aucune illustration</div>
          )}
          <p className="mt-2 text-center text-xs text-cream-400">{selectedLook ? selectedLook.name : "Illustration de base"}</p>
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <AssetField label="Illustration de base" hint="Affichée au centre tant qu'aucun look n'est choisi." category="characters" aspect="aspect-[3/4]" value={appearance.baseAsset ?? wardrobe.baseAsset} onChange={(baseAsset) => onChange(withOptional(appearance, { baseAsset: baseAsset || undefined, lookId: undefined }))} />
          <div className="flex flex-wrap gap-2">
            <Btn icon="plus" onClick={() => setImportingLook(true)}>Importer un look</Btn>
            {appearance.lookId && <Btn onClick={() => onChange(withOptional(appearance, { lookId: undefined }))}>Revenir à la base</Btn>}
          </div>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {looks.map((look) => (
              <li key={look.id}>
                <button type="button" aria-pressed={appearance.lookId === look.id} onClick={() => onChange({ ...appearance, lookId: look.id })} className={cn("w-full overflow-hidden rounded-xl border bg-black text-left", appearance.lookId === look.id ? "border-ember-400" : "border-white/10")}>
                  <span className="relative block aspect-[3/4]"><StoredImage asset={look.asset} alt="" fill sizes="140px" className="object-contain object-bottom" /></span>
                  <span className="block truncate px-2 py-1.5 text-xs font-semibold">{look.name}</span>
                </button>
              </li>
            ))}
          </ul>
          <Btn variant="ghost" onClick={() => setLayersOpen((open) => !open)}>{layersOpen ? "Masquer les calques" : "Composer avec les calques"}</Btn>
          {layersOpen && (
            <>
              <SelectInput label="Silhouette" value={bodyId} onValue={chooseBody}
                options={[{ value: "", label: "Aucune (utiliser les images)" }, ...wardrobe.bodies.map((b) => ({ value: b.id, label: `${b.name} · silhouette ${b.rig.toUpperCase()}` }))]} />
              {bodyId && (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {(Object.keys(slotLabels) as OutfitSlot[]).map((slot) => (
                      <SelectInput key={slot} label={slotLabels[slot]} value={outfit[slot] ?? ""}
                        options={[...(REQUIRED_SLOTS.includes(slot) ? [] : [{ value: "", label: "Aucun" }]), ...wardrobe.items.filter((i) => i.slot === slot && isCompatible(i, bodyId)).map((i) => ({ value: i.id, label: i.name }))]}
                        onValue={(id) => {
                          const item = wardrobe.items.find((i) => i.id === id);
                          onChange({ ...withOptional(appearance, { lookId: undefined }), outfit: item ? equip(outfit, item, bodyId) : unequip(outfit, slot) });
                        }} />
                    ))}
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-cream-300">Calques personnalisés</p>
                    <p className="mb-2 text-xs text-cream-400">Images transparentes alignées sur le gabarit {CHARACTER_CANVAS.width} × {CHARACTER_CANVAS.height}.</p>
                    <ul className="mb-2 flex flex-col gap-2">
                      {customLayers.map((l, i) => (
                        <li key={`${l.asset}${i}`} className="flex items-center gap-2">
                          <span className="min-w-0 flex-1 truncate text-xs text-cream-400">Calque {i + 1}</span>
                          <div className="w-44"><Select aria-label={`Plan du calque ${i + 1}`} value={l.depth} options={optionsOf(customDepths)} onValue={(d) => setCustom(customLayers.map((x, n) => (n === i ? { ...x, depth: d as LayerDepth } : x)))} /></div>
                          <IconBtn icon="close" label={`Retirer le calque ${i + 1}`} onClick={() => setCustom(customLayers.filter((_, n) => n !== i))} />
                        </li>
                      ))}
                    </ul>
                    <div className="flex flex-wrap gap-2">
                      <Btn icon="hanger" onClick={() => setPicking("clothing")}>Vêtement</Btn>
                      <Btn icon="sparkle" onClick={() => setPicking("accessories")}>Accessoire</Btn>
                    </div>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>
      {picking && <MediaPicker category={picking} onClose={() => setPicking(null)} onPick={(asset) => setCustom([...customLayers, { depth: picking === "clothing" ? "clothing_outer" : "accessory_body", asset }])} />}
      {importingLook && <MediaPicker category="characters" onClose={() => setImportingLook(false)} onPick={(asset, name) => {
        void wardrobeLibrary.saveLook(name, asset).then((look) => {
          setExtraLooks((list) => [...list, look]);
          onChange({ ...appearance, lookId: look.id });
          toast("Look ajouté au dressing.");
        }).catch(() => toast("Le look n'a pas pu être enregistré. Appliquez la migration des looks."));
      }} />}
    </Panel>
  );
}

export function CharactersTab() {
  const { doc, update, location } = useEditor();
  const { wardrobe } = useStudio();
  const guardedDelete = useGuardedDelete();
  const [selected, setSelected] = useState(location.characterId);
  const [name, setName] = useState("");
  const current = doc.characters.find((c) => c.id === selected) ?? doc.characters[0];

  const setList = (f: (l: StudioCharacter[]) => StudioCharacter[]) => update((d) => ({ ...d, characters: f(d.characters) }));
  const set = (p: Partial<StudioCharacter>) => setList((l) => l.map((c) => (c.id === current.id ? { ...c, ...p } : c)));
  const setVisuals = (p: Partial<CharacterVisuals>) => setList((l) => l.map((c) => (c.id === current.id ? { ...c, visuals: withOptional(c.visuals, p) } : c)));

  const remove = async () => {
    if (!(await guardedDelete({ kind: "character", id: current.id }, current.name))) return;
    update((d) => {
      const initialRelationships = { ...d.rules.initialRelationships };
      delete initialRelationships[current.id];
      return { ...d, characters: d.characters.filter((c) => c.id !== current.id), rules: { ...d.rules, initialRelationships } };
    });
  };

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[17rem_1fr]">
      <Panel className="lg:sticky lg:top-4">
        <form className="mb-3 flex gap-2" onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          const c = { ...createCharacter(name), isPlayable: doc.characters.length === 0 };
          setList((l) => [...l, c]);
          setSelected(c.id);
          setName("");
        }}>
          <input aria-label="Nom du nouveau personnage" placeholder="Nouveau personnage" className={inputClass} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          <Btn type="submit" variant="primary" icon="plus" aria-label="Ajouter le personnage" disabled={!name.trim()} />
        </form>
        <ul className="flex flex-col gap-1">
          {doc.characters.map((c, i) => (
            <li key={c.id} className={cn("flex items-center rounded-xl", c.id === current?.id ? "bg-white/10" : "hover:bg-white/5")}>
              <button type="button" aria-current={c.id === current?.id} onClick={() => setSelected(c.id)} className="flex min-w-0 flex-1 items-center gap-2.5 p-2 text-left">
                <span className="w-10 shrink-0 overflow-hidden rounded-lg bg-ink-800"><CharacterPortrait character={toCharacter(c)} catalog={wardrobe} /></span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{c.name || "Sans nom"}</span>
                  <span className="block truncate text-xs text-cream-400">{c.isPlayable ? "Jouable" : c.role || "—"}</span>
                </span>
              </button>
              <MoveButtons index={i} count={doc.characters.length} label={c.name} onMove={(a, b) => setList((l) => move(l, a, b))} />
            </li>
          ))}
        </ul>
      </Panel>

      {!current ? (
        <EmptyState icon="users" title="Aucun personnage" description="Saisissez un nom pour créer le premier personnage de l'histoire." />
      ) : (
        <div key={current.id} className="flex min-w-0 flex-col gap-5">
          <Panel title={current.name || "Sans nom"} action={<Btn variant="ghost" icon="trash" onClick={() => void remove()}>Supprimer</Btn>}>
            <div className="grid gap-4 md:grid-cols-[1fr_7rem_1fr]">
              <TextInput label="Nom" value={current.name} maxLength={80} onValue={(v) => set({ name: v })} />
              <NumberInput label="Âge" optional min={0} value={current.age} onValue={(v) => set({ age: v ?? null })} />
              <TextInput label="Rôle" value={current.role} maxLength={120} placeholder="Chanteuse, inspecteur…" onValue={(role) => set({ role })} />
            </div>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <TextArea label="Description" rows={4} value={current.bio} maxLength={3000} onValue={(bio) => set({ bio })} />
              <TextArea label="Personnalité" rows={4} value={current.personality} maxLength={3000} onValue={(personality) => set({ personality })} />
            </div>
            <Check label="Personnage incarné par le joueur" checked={current.isPlayable} onChange={(isPlayable) => set({ isPlayable })} />
          </Panel>
          <Panel title="Apparence">
            <div className="grid max-w-xl grid-cols-2 gap-4">
              <AssetField label="Portrait" hint="Page de l'histoire." category="characters" aspect="aspect-square" value={current.visuals.portrait} onChange={(portrait) => setVisuals({ portrait })} />
              <AssetField label="Illustration en pied" hint="Sur scène, sans tenue du dressing." category="characters" aspect="aspect-square" value={current.visuals.sprite} onChange={(sprite) => setVisuals({ sprite })} />
            </div>
          </Panel>
          <Variants title="Expressions faciales" category="expressions" list={current.visuals.expressions ?? []} onChange={(expressions) => setVisuals({ expressions })} />
          <Variants title="Poses" category="poses" list={current.visuals.poses ?? []} onChange={(poses) => setVisuals({ poses })} />
          <WardrobePanel appearance={current.appearance} onChange={(appearance) => set({ appearance })} />
        </div>
      )}
    </div>
  );
}
