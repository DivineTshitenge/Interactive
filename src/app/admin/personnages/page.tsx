import type { Metadata } from "next";
import { Suspense } from "react";
import { CharactersList } from "@/components/studio/characters-list";

export const metadata: Metadata = { title: "Personnages · Studio", robots: { index: false, follow: false } };

export default function Page() {
  return (
    <Suspense>
      <CharactersList />
    </Suspense>
  );
}
