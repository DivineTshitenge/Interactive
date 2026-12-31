import type { Metadata } from "next";
import { Suspense } from "react";
import { QueryStory } from "@/components/stories/live-catalog";
import { repositories } from "@/data";

export const metadata: Metadata = { title: "Histoire" };

export default async function Page() {
  const catalog = await repositories.wardrobe.getCatalog();
  return (
    <Suspense>
      <QueryStory view="details" catalog={catalog} />
    </Suspense>
  );
}
