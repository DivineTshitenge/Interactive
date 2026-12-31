"use client";

import { useState } from "react";
import { LookPreview } from "@/components/character/look-preview";
import { Button } from "@/components/ui/button";
import { StoredImage } from "@/components/ui/stored-image";
import type { WardrobeCatalog } from "@/data/repositories";
import { findLook, lookAsset } from "@/engine/wardrobe/looks";
import type { CharacterAppearance } from "@/engine/wardrobe/types";
import { cn } from "@/lib/cn";

/** Dressing ouvert pendant une scène : le joueur choisit un look déjà préparé. */
export function LookChoice({
  catalog,
  initial,
  characterName,
  onConfirm,
}: {
  catalog: WardrobeCatalog;
  initial: CharacterAppearance;
  characterName: string;
  onConfirm: (appearance: CharacterAppearance) => void;
}) {
  const looks = (catalog.looks ?? []).filter((look) => !look.archived);
  const [appearance, setAppearance] = useState<CharacterAppearance>(initial);
  const selected = findLook(looks, appearance.lookId);
  const preview = lookAsset(appearance, looks, catalog.baseAsset);

  return (
    <div className="absolute inset-0 z-30 overflow-auto bg-ink-950/95 p-4 backdrop-blur-xl md:p-8">
      <div className="mx-auto grid w-full max-w-4xl gap-6 lg:grid-cols-[minmax(0,18rem)_1fr]">
        <div>
          <p className="text-xs font-bold tracking-[0.18em] text-ember-300 uppercase">Dressing</p>
          <h2 className="mt-2 font-display text-3xl">Choisissez le look de {characterName}</h2>
          <p className="mt-2 text-sm text-cream-300">La scène continue après votre choix.</p>
          <div className="mt-4">
            <LookPreview asset={preview} label={selected?.name ?? "Illustration de base"} />
          </div>
          <p className="mt-2 text-center text-sm text-cream-300">{selected?.name ?? "Illustration de base"}</p>
        </div>
        <div>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {looks.map((look) => {
              const active = appearance.lookId === look.id;
              return (
                <li key={look.id}>
                  <button type="button" aria-pressed={active} onClick={() => setAppearance({ ...appearance, lookId: look.id })} className={cn("w-full overflow-hidden rounded-2xl border-2 bg-black text-left", active ? "border-ember-400" : "border-transparent hover:border-white/20")}>
                    <span className="relative block aspect-[3/4]">
                      <StoredImage asset={look.asset} alt="" fill sizes="180px" className="object-contain object-bottom" />
                    </span>
                    <span className="block px-2.5 py-2 text-xs font-semibold md:text-sm">{look.name}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          {looks.length === 0 && <p className="text-sm text-cream-300">Aucun look n&apos;est encore proposé. Vous pouvez continuer avec la tenue actuelle.</p>}
          <div className="mt-5">
            <Button disabled={looks.length > 0 && !appearance.lookId} onClick={() => onConfirm(appearance)}>
              Porter ce look
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
