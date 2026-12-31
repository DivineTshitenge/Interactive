import type { Metadata } from "next";
import { Suspense } from "react";
import { StoriesList } from "@/components/studio/stories-list";

export const metadata: Metadata = { title: "Histoires · Studio", robots: { index: false, follow: false } };

export default function Page() {
  return (
    <Suspense>
      <StoriesList />
    </Suspense>
  );
}
