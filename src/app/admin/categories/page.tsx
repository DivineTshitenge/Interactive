import type { Metadata } from "next";
import { Suspense } from "react";
import { CategoriesManager } from "@/components/studio/categories-manager";

export const metadata: Metadata = { title: "Catégories · Studio", robots: { index: false, follow: false } };

export default function Page() {
  return (
    <Suspense>
      <CategoriesManager />
    </Suspense>
  );
}
