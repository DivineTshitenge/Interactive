import type { Metadata } from "next";
import { Suspense } from "react";
import { MediaLibrary } from "@/components/studio/media";

export const metadata: Metadata = { title: "Médiathèque · Studio", robots: { index: false, follow: false } };

export default function Page() {
  return (
    <Suspense>
      <MediaLibrary />
    </Suspense>
  );
}
