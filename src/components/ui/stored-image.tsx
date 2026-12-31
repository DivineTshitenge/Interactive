"use client";

import Image, { type ImageProps } from "next/image";
import { useState } from "react";
import type { AssetKey } from "@/domain/common";
import { assetUrl, localAssetResolver } from "@/services/storage/assets";

type Props = Omit<ImageProps, "src" | "onError"> & { asset: AssetKey };

/** Image servie par Supabase Storage, avec repli sur la copie embarquée. */
export function StoredImage({ asset, alt, ...props }: Props) {
  const [failed, setFailed] = useState<AssetKey | null>(null);
  const remote = assetUrl(asset);
  const local = localAssetResolver.getUrl(asset);
  const src = failed === asset ? local : remote;
  return <Image {...props} alt={alt} src={src} onError={src === local ? undefined : () => setFailed(asset)} />;
}
