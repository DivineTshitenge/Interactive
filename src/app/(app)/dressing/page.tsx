import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/section";
import { WardrobePageClient } from "@/components/wardrobe/wardrobe-page";
import { repositories } from "@/data";

export const metadata: Metadata = { title: "Dressing" };

export default async function WardrobePage() {
  const [catalog, initial] = await Promise.all([repositories.wardrobe.getCatalog(), repositories.wardrobe.getDefaultAppearance()]);
  return (
    <div className="container-page">
      <PageHeader eyebrow="Votre style" title="Dressing" description="Choisissez un look déjà composé et voyez le rendu sur l'illustration centrale." />
      <WardrobePageClient catalog={catalog} initial={initial} />
    </div>
  );
}
