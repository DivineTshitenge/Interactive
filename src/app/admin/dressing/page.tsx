import type { Metadata } from "next";
import { WardrobeManager } from "@/components/studio/wardrobe-manager";

export const metadata: Metadata = { title: "Dressing · Studio", robots: { index: false, follow: false } };

export default function Page() {
  return <WardrobeManager />;
}
