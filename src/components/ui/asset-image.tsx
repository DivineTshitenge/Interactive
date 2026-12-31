import type { AssetKey } from "@/domain/common";
import { cn } from "@/lib/cn";
import { StoredImage } from "./stored-image";

interface AssetImageProps {
  asset: AssetKey;
  alt?: string;
  className?: string;
  eager?: boolean;
  sizes?: string;
}

/** Image plein cadre résolue depuis une clé d'asset. Le parent doit être positionné. */
export function AssetImage({ asset, alt = "", className, eager, sizes = "100vw" }: AssetImageProps) {
  if (!asset) return <div aria-hidden="true" className={cn("kuba-pattern absolute inset-0 bg-ink-800", className)} />;
  return (
    <StoredImage
      asset={asset}
      alt={alt}
      fill
      sizes={sizes}
      loading={eager ? "eager" : "lazy"}
      draggable={false}
      className={cn("object-cover select-none", className)}
    />
  );
}
