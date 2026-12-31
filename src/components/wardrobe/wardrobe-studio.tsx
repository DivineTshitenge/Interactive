"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { LayeredCharacter, SLOT_CROPS } from "@/components/character/layered-character";
import { LookPreview } from "@/components/character/look-preview";
import { Button } from "@/components/ui/button";
import { ChipGroup } from "@/components/ui/chip";
import { Icon } from "@/components/ui/icon";
import { Notice } from "@/components/ui/notice";
import { StoredImage } from "@/components/ui/stored-image";
import { layerLabels, wardrobeCategoryLabels } from "@/config/labels";
import type { WardrobeCatalog } from "@/data/repositories";
import { composeLayers, sortLayers } from "@/engine/wardrobe/layers";
import { findLook, lookAsset } from "@/engine/wardrobe/looks";
import { equip, isEquipped, itemsFor, unequip, WARDROBE_CATEGORIES } from "@/engine/wardrobe/outfit";
import type { CharacterAppearance, WardrobeCategory, WardrobeItem } from "@/engine/wardrobe/types";
import { cn } from "@/lib/cn";

/** Essayage en mémoire : rien n'est enregistré dans cette phase. */
export function WardrobeStudio({ catalog, initial }: { catalog: WardrobeCatalog; initial: CharacterAppearance }) {
  const [category, setCategory] = useState<WardrobeCategory>("clothing");
  const [appearance, setAppearance] = useState<CharacterAppearance>({ ...initial, lookId: undefined });
  const [layersOpen, setLayersOpen] = useState(false);
  const { bodyId, outfit } = appearance;
  const looks = (catalog.looks ?? []).filter((look) => !look.archived);
  const selectedLook = findLook(looks, appearance.lookId);
  const preview = lookAsset(appearance, looks, catalog.baseAsset);
  const layers = composeLayers(appearance, catalog.bodies, catalog.items);
  const items = itemsFor(catalog.items, category, bodyId);
  const rig = catalog.bodies.find((b) => b.id === bodyId)?.rig;
  const skins = catalog.bodies.filter((b) => b.rig === rig);
  const showLayers = layersOpen && !selectedLook;

  function toggle(item: WardrobeItem) {
    const next = isEquipped(outfit, item) ? unequip(outfit, item.slot) : equip(outfit, item, bodyId);
    setAppearance({ bodyId, outfit: next, baseAsset: appearance.baseAsset });
    setLayersOpen(true);
  }

  function chooseLook(id: string) {
    setLayersOpen(false);
    setAppearance({ ...appearance, lookId: appearance.lookId === id ? undefined : id });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-10">
      <div className="-mx-5 bg-ink-950/90 px-5 py-3 md:-mx-8 md:px-8 lg:sticky lg:top-24 lg:z-20 lg:mx-0 lg:self-start lg:bg-transparent lg:p-0">
        <div className="relative flex h-[38dvh] min-h-64 justify-center overflow-hidden rounded-3xl border border-white/10 bg-black lg:h-[calc(100dvh-9rem)] lg:max-h-[46rem]">
          {showLayers ? (
            <LayeredCharacter layers={layers} label="Aperçu de votre personnage" className="relative my-2 h-[calc(100%-1rem)]" />
          ) : (
            <LookPreview asset={preview} label={selectedLook ? selectedLook.name : "Illustration de base"} className="h-full max-w-none rounded-none" />
          )}
          <button type="button" onClick={() => { setAppearance({ ...initial, lookId: undefined }); setLayersOpen(false); }} aria-label="Rétablir l'illustration de base" className="glass absolute top-3 right-3 grid size-10 place-items-center rounded-full">
            <Icon name="refresh" className="size-4" />
          </button>
          {showLayers && (
            <ol aria-label="Calques affichés, de l'avant vers l'arrière" className="absolute bottom-4 left-4 hidden flex-col-reverse gap-1 xl:flex">
              {layers.map((layer) => (
                <li key={layer.asset} className="flex items-center gap-1.5 text-[11px] text-cream-300">
                  <Icon name="layers" className="size-3 text-ember-300" /> {layerLabels[layer.depth]}
                </li>
              ))}
            </ol>
          )}
        </div>
        <p className="mt-3 text-center text-sm text-cream-300">{selectedLook ? selectedLook.name : showLayers ? "Tenue composée" : "Illustration de base"}</p>
      </div>

      <div className="min-w-0">
        <h2 className="mb-3 text-sm font-bold text-cream-300">Looks</h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <li>
            <button type="button" aria-pressed={!appearance.lookId && !showLayers} onClick={() => { setAppearance({ ...appearance, lookId: undefined }); setLayersOpen(false); }} className={cn("flex h-full w-full flex-col overflow-hidden rounded-2xl border-2 bg-black text-left", !appearance.lookId && !showLayers ? "border-ember-400" : "border-transparent hover:border-white/20")}>
              <span className="relative block aspect-[3/4]">
                {catalog.baseAsset && <StoredImage asset={catalog.baseAsset} alt="" fill sizes="180px" className="object-contain object-bottom" />}
              </span>
              <span className="block px-2.5 py-2 text-xs font-semibold md:text-sm">Illustration de base</span>
            </button>
          </li>
          {looks.map((look) => {
            const selected = appearance.lookId === look.id;
            return (
              <li key={look.id}>
                <button type="button" aria-pressed={selected} onClick={() => chooseLook(look.id)} className={cn("relative flex h-full w-full flex-col overflow-hidden rounded-2xl border-2 bg-black text-left", selected ? "border-ember-400" : "border-transparent hover:border-white/20")}>
                  <span className="relative block aspect-[3/4]">
                    <StoredImage asset={look.asset} alt="" fill sizes="180px" className="object-contain object-bottom" />
                  </span>
                  <span className="block px-2.5 py-2 text-xs font-semibold md:text-sm">{look.name}</span>
                  {selected && (
                    <span className="bg-ember absolute top-2 right-2 grid size-6 place-items-center rounded-full text-ink-950">
                      <Icon name="check" className="size-3.5" />
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>

        <div className="mt-8">
          <Button variant="secondary" onClick={() => { setLayersOpen((open) => !open); setAppearance({ ...appearance, lookId: undefined }); }}>
            {layersOpen ? "Masquer les calques" : "Composer avec les calques"}
          </Button>
        </div>

        {layersOpen && (
          <>
            <ChipGroup
              label="Catégories du dressing"
              className="-mx-5 mt-5 px-5 md:mx-0 md:px-0"
              value={category}
              onChange={setCategory}
              options={WARDROBE_CATEGORIES.map((c) => ({ value: c, label: wardrobeCategoryLabels[c] }))}
            />
            <AnimatePresence initial={false}>
              <motion.ul key={category} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }} className="mt-5 grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-3">
                {items.map((item) => {
                  const selected = isEquipped(outfit, item);
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        aria-pressed={selected}
                        onClick={() => toggle(item)}
                        className={cn("relative flex h-full w-full flex-col overflow-hidden rounded-2xl border-2 bg-ink-800 text-left transition", selected ? "border-ember-400 bg-ink-700" : "border-transparent hover:border-white/20")}
                      >
                        <span className="block bg-[radial-gradient(circle,#6b5878_0%,transparent_72%)] p-1.5">
                          <LayeredCharacter layers={sortLayers(item.layers)} crop={SLOT_CROPS[item.slot]} />
                        </span>
                        <span className="block px-2.5 pb-2.5 text-xs leading-snug font-semibold md:text-sm">{item.name}</span>
                        {selected && (
                          <span className="bg-ember absolute top-2 right-2 grid size-6 place-items-center rounded-full text-ink-950">
                            <Icon name="check" className="size-3.5" />
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </motion.ul>
            </AnimatePresence>
            <div className="mt-8">
              <h2 className="mb-3 text-sm font-bold text-cream-300">Teint</h2>
              <ChipGroup label="Teint" value={bodyId} onChange={(id) => setAppearance({ bodyId: id, outfit })} options={skins.map((b) => ({ value: b.id, label: b.name }))} />
            </div>
          </>
        )}

        <div className="mt-8 flex flex-col gap-4">
          <Button disabled className="sm:self-start">
            <Icon name="lock" className="size-4" /> Enregistrer la tenue
          </Button>
          <Notice>
            Mode essayage : choisissez un look pour voir le rendu sur l&apos;illustration centrale. Les calques restent disponibles. L&apos;enregistrement des tenues arrivera plus tard.
          </Notice>
        </div>
      </div>
    </div>
  );
}
