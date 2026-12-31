"use client";

import { useCallback, useState } from "react";
import { LayeredCharacter, SLOT_CROPS } from "@/components/character/layered-character";
import { LookPreview } from "@/components/character/look-preview";
import { StoredImage } from "@/components/ui/stored-image";
import { EmptyState } from "@/components/ui/empty-state";
import { wardrobeCategoryLabels } from "@/config/labels";
import type { CharacterLook, GraphicLayer, OutfitSlot, WardrobeCategory, WardrobeGroup } from "@/engine/wardrobe/types";
import { groupOf, WARDROBE_CATEGORIES, WARDROBE_GROUPS } from "@/engine/wardrobe/outfit";
import { sortLayers } from "@/engine/wardrobe/layers";
import { useStudio } from "./context";
import { AssetField } from "./media";
import { Btn, Header, Loaded, Panel, SelectInput, TextInput, useFeedback, useResource, useTask } from "./ui";

const groupLabels: Record<WardrobeGroup, string> = {
  top: "Hauts", bottom: "Bas", dress: "Robes", jacket: "Vestes", shoes: "Chaussures", hair: "Coiffures",
  jewelry: "Bijoux", bag: "Sacs", glasses: "Lunettes", other: "Autres",
};

const slotFor: Record<WardrobeGroup, OutfitSlot> = {
  top: "top", bottom: "bottom", dress: "dress", jacket: "jacket", shoes: "shoes", hair: "hair",
  jewelry: "neck", bag: "bag", glasses: "glasses", other: "hand",
};

const categoryFor = (group: WardrobeGroup): WardrobeCategory =>
  group === "shoes" ? "shoes" : group === "hair" ? "hair" : group === "jewelry" || group === "bag" || group === "glasses" || group === "other" ? "accessory" : "clothing";

export function WardrobeManager() {
  const { wardrobeLibrary, wardrobe } = useStudio();
  const resource = useResource(useCallback(() => wardrobeLibrary.list(), [wardrobeLibrary]));
  const looksResource = useResource(useCallback(() => wardrobeLibrary.listLooks().catch(() => []), [wardrobeLibrary]));
  const baseResource = useResource(useCallback(() => wardrobeLibrary.getBaseAsset().catch(() => ""), [wardrobeLibrary]));
  const { confirm, toast } = useFeedback();
  const { busy, run } = useTask();
  const [name, setName] = useState("");
  const [group, setGroup] = useState<WardrobeGroup>("dress");
  const [asset, setAsset] = useState("");
  const [filter, setFilter] = useState<WardrobeGroup | "all">("all");
  const [lookName, setLookName] = useState("");
  const [lookAsset, setLookAsset] = useState("");
  const [previewLook, setPreviewLook] = useState<CharacterLook | null>(null);
  const baseAsset = baseResource.data || wardrobe.baseAsset || "";

  return (
    <>
      <Header title="Dressing" description="Importez des looks déjà composés et des vêtements. Les retirer de la bibliothèque ne supprime ni les fichiers ni les tenues déjà portées." />
      <div className="mb-5 grid items-start gap-5 lg:grid-cols-[16rem_1fr]">
        <Panel title="Illustration centrale">
          <LookPreview asset={previewLook?.asset ?? baseAsset} label={previewLook?.name ?? "Illustration de base"} />
          <p className="mt-2 text-center text-xs text-cream-400">{previewLook ? previewLook.name : "Illustration de base"}</p>
        </Panel>
        <div className="flex flex-col gap-5">
          <Panel title="Looks déjà composés">
            <div className="grid gap-3 md:grid-cols-2">
              <TextInput label="Nom du look" value={lookName} maxLength={80} onValue={setLookName} />
              <AssetField label="Illustration du look" category="characters" aspect="aspect-[3/4]" value={lookAsset} onChange={setLookAsset} />
            </div>
            <p className="mt-2 text-xs text-cream-400">Un look est une illustration complète. Il s&apos;ajoute au dressing du joueur et s&apos;affiche tel quel au centre.</p>
            <Btn className="mt-3" variant="primary" disabled={busy || !lookName.trim() || !lookAsset} onClick={() => void run(async () => {
              const look = await wardrobeLibrary.saveLook(lookName, lookAsset);
              setLookName("");
              setLookAsset("");
              setPreviewLook(look);
              await looksResource.reload();
            }, "Look ajouté au dressing.")}>Ajouter le look</Btn>
            <Loaded resource={looksResource}>
              {(looks) => (
                <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {(wardrobe.looks ?? []).filter((look) => !looks.some((item) => item.id === look.id)).map((look) => (
                    <li key={look.id}>
                      <button type="button" onClick={() => setPreviewLook(look)} className="w-full overflow-hidden rounded-xl border border-white/10 bg-black text-left">
                        <span className="relative block aspect-[3/4]"><StoredImage asset={look.asset} alt="" fill sizes="140px" className="object-contain object-bottom" /></span>
                        <span className="block truncate px-2 py-1.5 text-xs font-semibold">{look.name}</span>
                      </button>
                    </li>
                  ))}
                  {looks.map((look) => (
                    <li key={look.id} className="rounded-xl border border-white/10 bg-ink-900 p-2">
                      <button type="button" onClick={() => setPreviewLook(look)} className="w-full overflow-hidden rounded-lg bg-black text-left">
                        <span className="relative block aspect-[3/4]"><StoredImage asset={look.asset} alt="" fill sizes="140px" className="object-contain object-bottom" /></span>
                        <span className="mt-1 block truncate text-xs font-semibold">{look.name}{look.archived ? " · retiré" : ""}</span>
                      </button>
                      <Btn className="mt-2" disabled={busy} onClick={() => void (async () => {
                        if (!look.archived && !(await confirm({ title: "Retirer ce look ?", message: "Il ne sera plus proposé. Le fichier et les tenues déjà utilisées sont conservés.", confirmLabel: "Retirer" }))) return;
                        await wardrobeLibrary.setLookArchived(look.id, !look.archived);
                        toast(look.archived ? "Look de nouveau proposé." : "Look retiré du dressing.");
                        await looksResource.reload();
                      })()}>{look.archived ? "Remettre" : "Retirer"}</Btn>
                    </li>
                  ))}
                </ul>
              )}
            </Loaded>
          </Panel>
          <Panel title="Illustration de base">
            <AssetField label="Image centrale" hint="Montrée au joueur avant le choix d'un look." category="characters" aspect="aspect-[3/4]" value={baseAsset} onChange={(next) => void run(async () => {
              await wardrobeLibrary.setBaseAsset(next);
              setPreviewLook(null);
              await baseResource.reload();
            }, "Illustration de base enregistrée.")} />
          </Panel>
        </div>
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-[20rem_1fr]">
        <Panel title="Nouvel article">
          <div className="flex flex-col gap-3">
            <TextInput label="Nom" value={name} maxLength={80} onValue={setName} />
            <SelectInput label="Catégorie" value={group} onValue={(v) => setGroup(v as WardrobeGroup)} options={WARDROBE_GROUPS.map((g) => ({ value: g, label: groupLabels[g] }))} />
            <AssetField label="Illustration" category={categoryFor(group) === "accessory" ? "accessories" : "clothing"} value={asset} onChange={setAsset} />
            <p className="text-xs text-cream-400">L&apos;image doit être alignée sur le gabarit 400 × 1000, ou réglée ensuite dans le personnage.</p>
            <Btn variant="primary" disabled={busy || !name.trim() || !asset} onClick={() => void run(async () => {
              const layer: GraphicLayer = { depth: group === "hair" ? "hair_front" : group === "shoes" ? "shoes" : group === "jacket" ? "clothing_outer" : categoryFor(group) === "accessory" ? "accessory_body" : "clothing", asset };
              await wardrobeLibrary.save({ name, category: categoryFor(group), slot: slotFor[group], group, layers: [layer], compatibleBodies: wardrobe.bodies.map((b) => b.id) });
              setName("");
              setAsset("");
              await resource.reload();
            }, "Article ajouté.")}>Ajouter à la bibliothèque</Btn>
          </div>
        </Panel>
        <Loaded resource={resource}>
          {(items) => {
            const shown = items.filter((item) => filter === "all" || groupOf(item) === filter);
            return (
              <div className="flex flex-col gap-4">
                <div className="flex flex-wrap gap-2">
                  <Btn variant={filter === "all" ? "primary" : "secondary"} onClick={() => setFilter("all")}>Tout</Btn>
                  {WARDROBE_GROUPS.map((g) => <Btn key={g} variant={filter === g ? "primary" : "secondary"} onClick={() => setFilter(g)}>{groupLabels[g]}</Btn>)}
                </div>
                {shown.length === 0 && <EmptyState icon="hanger" title="Aucun article" description="Importez une illustration pour l'ajouter au dressing." />}
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                  {shown.map((item) => (
                    <li key={item.id} className="rounded-2xl border border-white/[0.07] bg-ink-900 p-3">
                      <LayeredCharacter layers={sortLayers(item.layers)} crop={SLOT_CROPS[item.slot]} />
                      <p className="mt-2 truncate text-sm font-semibold">{item.name}</p>
                      <p className="text-xs text-cream-400">{wardrobeCategoryLabels[item.category]} · {groupLabels[groupOf(item)]}{item.archived ? " · retiré" : ""}</p>
                      <Btn className="mt-2" disabled={busy} onClick={() => void (async () => {
                        if (!item.archived && !(await confirm({ title: "Retirer cet article ?", message: "Il ne sera plus proposé. Les fichiers et les tenues déjà utilisées sont conservés.", confirmLabel: "Retirer" }))) return;
                        await wardrobeLibrary.setArchived(item.id, !item.archived);
                        toast(item.archived ? "Article de nouveau proposé." : "Article retiré de la bibliothèque.");
                        await resource.reload();
                      })()}>{item.archived ? "Remettre" : "Retirer"}</Btn>
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-cream-400">Les articles livrés avec l&apos;application restent disponibles : {wardrobe.items.filter((i) => !items.some((x) => x.id === i.id)).length}.</p>
                <p className="sr-only">{WARDROBE_CATEGORIES.join(" ")}</p>
              </div>
            );
          }}
        </Loaded>
      </div>
    </>
  );
}
