import type { Metadata } from "next";
import { Suspense } from "react";
import { StoryEditor } from "@/components/studio/editor/story-editor";

export const metadata: Metadata = { title: "Édition · Studio", robots: { index: false, follow: false } };

export default function Page() {
  return (
    <Suspense>
      <StoryEditor />
    </Suspense>
  );
}
