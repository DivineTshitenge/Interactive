"use client";

import { useMemo, useState } from "react";
import { LayeredCharacter } from "@/components/character/layered-character";
import { LookPreview } from "@/components/character/look-preview";
import { Button } from "@/components/ui/button";
import { AssetImage } from "@/components/ui/asset-image";
import type { WardrobeCatalog } from "@/data/repositories";
import type { CharacterAppearance } from "@/engine/wardrobe/types";
import { composeLayers } from "@/engine/wardrobe/layers";
import { findLook } from "@/engine/wardrobe/looks";
import { equip, itemsFor, WARDROBE_CATEGORIES } from "@/engine/wardrobe/outfit";
import { cleanPlayerName, outfitStepEnabled } from "@/engine/narrative/presentation";
import type { StoryNarrative } from "@/engine/narrative/types";
import { wardrobeCategoryLabels } from "@/config/labels";
import type { PlaySetup } from "@/engine/progression";
import type { CastMember } from "@/engine/wardrobe/cast";

export function PlayerSetup({
  narrative,
  cast,
  catalog,
  background,
  onReady,
}: {
  narrative: StoryNarrative;
  cast: CastMember[];
  catalog: WardrobeCatalog;
  background: string;
  onReady: (setup: PlaySetup) => void;
}) {
  const playable = cast.find((c) => c.isPlayable) ?? cast[0];
  const proposed = narrative.playerSetup?.defaultPlayerName?.trim() || playable?.name || "";
  const [name, setName] = useState(proposed);
  const [step, setStep] = useState<"name" | "outfit">("name");
  const presets = narrative.playerSetup?.presets ?? [];
  const compose = narrative.playerSetup?.outfitMode === "compose";
  const [appearance, setAppearance] = useState<CharacterAppearance>(presets[0]?.appearance ?? playable?.appearance ?? { bodyId: catalog.bodies[0]?.id ?? "", outfit: {} });
  const layers = useMemo(() => composeLayers(appearance, catalog.bodies, catalog.items), [appearance, catalog]);
  const looks = (catalog.looks ?? []).filter((look) => !look.archived);
  const selectedLook = findLook(catalog.looks, appearance.lookId);
  const wantsOutfit = outfitStepEnabled(narrative.playerSetup);

  function confirmName() {
    const playerName = cleanPlayerName(name) || proposed;
    if (wantsOutfit) setStep("outfit");
    else onReady({ playerName });
  }

  return (
    <main className="relative grid min-h-dvh place-items-center overflow-hidden bg-ink-900 p-4">
      <AssetImage asset={background} eager className="opacity-40" />
      <section className="relative w-full max-w-lg rounded-3xl border border-white/10 bg-ink-950/90 p-6 shadow-2xl">
        {step === "name" ? (
          <>
            <p className="text-xs font-bold tracking-[0.18em] text-ember-300 uppercase">Votre personnage</p>
            <h1 className="mt-2 font-display text-3xl">Comment vous appelez-vous ?</h1>
            <p className="mt-2 text-sm text-cream-300">Ce nom sera utilisé dans les dialogues. Il est distinct du nom de votre compte.</p>
            <label className="mt-5 block text-sm font-semibold" htmlFor="player-name">Nom du personnage</label>
            <input id="player-name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-white/10 bg-ink-900 px-4" />
            <div className="mt-5 flex flex-wrap gap-2">
              <Button onClick={confirmName}>Continuer</Button>
              {proposed && <Button variant="secondary" onClick={() => { setName(proposed); }}>Garder « {proposed} »</Button>}
            </div>
          </>
        ) : (
          <>
            <p className="text-xs font-bold tracking-[0.18em] text-ember-300 uppercase">Tenue</p>
            <h1 className="mt-2 font-display text-3xl">Choisissez votre apparence</h1>
            <div className="mx-auto mt-4 w-40">
              {selectedLook ? <LookPreview asset={selectedLook.asset} label={selectedLook.name} /> : layers.length > 0 ? <div className="mx-auto h-64 w-28"><LayeredCharacter layers={layers} label="Aperçu de la tenue" className="h-full" /></div> : <LookPreview asset={appearance.baseAsset ?? catalog.baseAsset} label="Illustration de base" />}
            </div>
            {looks.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                {looks.map((look) => (
                  <Button key={look.id} variant={appearance.lookId === look.id ? "primary" : "secondary"} onClick={() => setAppearance({ ...appearance, lookId: look.id })}>{look.name}</Button>
                ))}
              </div>
            )}
            {presets.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                {presets.map((preset) => (
                  <Button key={preset.id} variant="secondary" onClick={() => setAppearance(preset.appearance)}>{preset.name}</Button>
                ))}
              </div>
            )}
            {compose && appearance.bodyId && (
              <div className="mt-4 grid max-h-48 gap-2 overflow-auto">
                {WARDROBE_CATEGORIES.map((category) => (
                  <div key={category}>
                    <p className="text-xs font-semibold text-cream-400">{wardrobeCategoryLabels[category]}</p>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {itemsFor(catalog.items, category, appearance.bodyId).map((item) => (
                        <button key={item.id} type="button" className="rounded-full bg-white/10 px-3 py-1 text-xs" onClick={() => setAppearance({ ...appearance, lookId: undefined, outfit: equip(appearance.outfit, item, appearance.bodyId) })}>
                          {item.name}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="mt-5">
              <Button onClick={() => onReady({ playerName: cleanPlayerName(name) || proposed, outfits: playable ? { [playable.id]: appearance } : undefined })}>Commencer l&apos;histoire</Button>
            </div>
          </>
        )}
      </section>
    </main>
  );
}
