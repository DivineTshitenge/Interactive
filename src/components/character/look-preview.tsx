"use client";

import { StoredImage } from "@/components/ui/stored-image";
import type { AssetKey } from "@/domain/common";
import { cn } from "@/lib/cn";

/** Illustration centrale du dressing : look choisi, ou image de base. */
export function LookPreview({ asset, label, className }: { asset?: AssetKey; label: string; className?: string }) {
  return (
    <div className={cn("relative mx-auto aspect-[3/4] w-full max-w-sm overflow-hidden rounded-2xl bg-black", className)}>
      {asset ? (
        <StoredImage asset={asset} alt={label} fill sizes="420px" loading="eager" draggable={false} className="object-contain object-bottom select-none" />
      ) : (
        <p className="grid h-full place-items-center px-4 text-center text-sm text-cream-400">Choisissez un look pour voir le rendu.</p>
      )}
    </div>
  );
}
