import type { Metadata } from "next";
import { Suspense } from "react";
import { StudioPreview } from "@/components/studio/preview";

export const metadata: Metadata = { title: "Aperçu · Studio", robots: { index: false, follow: false } };

export default function Page() {
  return (
    <Suspense>
      <StudioPreview />
    </Suspense>
  );
}
