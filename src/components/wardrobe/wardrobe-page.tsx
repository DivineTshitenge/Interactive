"use client";

import type { WardrobeCatalog } from "@/data/repositories";
import type { CharacterAppearance } from "@/engine/wardrobe/types";
import { useLiveWardrobe } from "./use-live-wardrobe";
import { WardrobeStudio } from "./wardrobe-studio";

export function WardrobePageClient({ catalog, initial }: { catalog: WardrobeCatalog; initial: CharacterAppearance }) {
  const live = useLiveWardrobe(catalog);
  return <WardrobeStudio catalog={live} initial={initial} />;
}
