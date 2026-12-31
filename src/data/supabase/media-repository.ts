import type { SupabaseClient } from "@supabase/supabase-js";
import type { AssetKey, Id, IsoDate } from "@/domain/common";
import { STORY_ASSETS_BUCKET } from "@/services/storage/assets";
import { randomId } from "@/studio/model";
import { StudioError, toStudioError, unwrap } from "./studio-repository";

export const MEDIA_CATEGORIES = ["characters", "expressions", "poses", "backgrounds", "places", "covers", "clothing", "accessories", "sounds", "music", "ambience", "sfx", "videos"] as const;
export type MediaCategory = (typeof MEDIA_CATEGORIES)[number];

export const MEDIA_MAX_BYTES = 20 * 1024 * 1024;
export const VIDEO_MAX_BYTES = 50 * 1024 * 1024;
export const AUDIO_CATEGORIES: readonly MediaCategory[] = ["sounds", "music", "ambience", "sfx"];
export const isAudioCategory = (category: MediaCategory) => AUDIO_CATEGORIES.includes(category);

export interface MediaAsset {
  id: Id;
  name: string;
  category: MediaCategory;
  path: AssetKey;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
  createdAt: IsoDate;
}

export interface MediaMeasures {
  width?: number;
  height?: number;
  durationSeconds?: number;
}

interface Format { mime: string; ext: string }
const formats: Record<string, Format> = {
  png: { mime: "image/png", ext: "png" },
  jpg: { mime: "image/jpeg", ext: "jpg" },
  webp: { mime: "image/webp", ext: "webp" },
  avif: { mime: "image/avif", ext: "avif" },
  mp3: { mime: "audio/mpeg", ext: "mp3" },
  ogg: { mime: "audio/ogg", ext: "ogg" },
  wav: { mime: "audio/wav", ext: "wav" },
  webm: { mime: "audio/webm", ext: "webm" },
  m4a: { mime: "audio/mp4", ext: "m4a" },
  aac: { mime: "audio/aac", ext: "aac" },
  mp4: { mime: "video/mp4", ext: "mp4" },
  webmVideo: { mime: "video/webm", ext: "webm" },
};

export const IMAGE_ACCEPT = ".png,.jpg,.jpeg,.webp,.avif";
export const AUDIO_ACCEPT = ".mp3,.ogg,.wav,.webm,.m4a,.aac";
export const VIDEO_ACCEPT = ".mp4,.webm";
export const isAudio = (mime: string) => mime.startsWith("audio/");
export const isVideo = (mime: string) => mime.startsWith("video/");

/** Reconnaît le format d'après le contenu du fichier. Le SVG, qui peut contenir du script, est refusé. */
export function sniffFormat(bytes: Uint8Array, fileName = ""): Format | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  const starts = (...sig: number[]) => sig.every((b, i) => bytes[i] === b);
  if (starts(0x89, 0x50, 0x4e, 0x47)) return formats.png;
  if (starts(0xff, 0xd8, 0xff)) return formats.jpg;
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return formats.webp;
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WAVE") return formats.wav;
  if (ascii(4, 8) === "ftyp") {
    const brand = ascii(8, 12);
    if (brand === "avif" || brand === "avis") return formats.avif;
    if (brand === "M4A " || /\.m4a$/i.test(fileName)) return formats.m4a;
    if (/\.mp4$/i.test(fileName) || ["isom", "iso2", "mp41", "mp42", "avc1", "M4V ", "MSNV", "dash"].includes(brand)) return formats.mp4;
    return null;
  }
  if (ascii(0, 4) === "OggS") return formats.ogg;
  if (ascii(0, 3) === "ID3") return formats.mp3;
  if (starts(0x1a, 0x45, 0xdf, 0xa3)) return formats.webm;
  if (bytes[0] === 0xff && (bytes[1] & 0xf6) === 0xf0) return formats.aac;
  if (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) return formats.mp3;
  return null;
}

export function checkMedia(file: { name: string; size: number }, head: Uint8Array, category: MediaCategory): Format {
  if (file.size === 0) throw new StudioError("invalid_file", `« ${file.name} » est vide.`);
  const limit = category === "videos" ? VIDEO_MAX_BYTES : MEDIA_MAX_BYTES;
  if (file.size > limit) throw new StudioError("invalid_file", `« ${file.name} » dépasse ${category === "videos" ? "50" : "20"} Mo.`);
  let format = sniffFormat(head, file.name);
  if (format?.mime === "audio/webm" && category === "videos") format = formats.webmVideo;
  if (!format) throw new StudioError("invalid_file", `Format non pris en charge pour « ${file.name} ».`);
  if (category === "videos") {
    if (!isVideo(format.mime)) throw new StudioError("invalid_file", `« ${file.name} » n'est pas une vidéo MP4 ou WebM.`);
    return format;
  }
  if (isVideo(format.mime)) throw new StudioError("invalid_file", `Importez « ${file.name} » dans la catégorie Vidéos.`);
  if (isAudio(format.mime) !== isAudioCategory(category)) {
    throw new StudioError("invalid_file", isAudioCategory(category) ? `« ${file.name} » n'est pas un fichier audio.` : `Importez « ${file.name} » dans une catégorie audio.`);
  }
  return format;
}

export function mediaName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").trim().slice(0, 120) || "Sans titre";
}

interface Row { id: string; name: string; category: MediaCategory; path: string; mime_type: string; size_bytes: number; width: number | null; height: number | null; duration_seconds: number | string | null; created_at: string }
const COLUMNS = "id,name,category,path,mime_type,size_bytes,width,height,duration_seconds,created_at";
const toAsset = (r: Row): MediaAsset => ({
  id: r.id, name: r.name, category: r.category, path: r.path, mimeType: r.mime_type, sizeBytes: Number(r.size_bytes),
  width: r.width, height: r.height, durationSeconds: r.duration_seconds === null ? null : Number(r.duration_seconds), createdAt: r.created_at,
});

/** Fichiers dans Supabase Storage, métadonnées dans PostgreSQL. */
export function createMediaRepository(client: SupabaseClient) {
  const bucket = () => client.storage.from(STORY_ASSETS_BUCKET);
  const table = () => client.from("media_assets");

  return {
    async list(): Promise<MediaAsset[]> {
      return (unwrap(await table().select(COLUMNS).order("created_at", { ascending: false })) as Row[]).map(toAsset);
    },

    async upload(file: Blob & { name: string }, category: MediaCategory, measures: MediaMeasures = {}): Promise<MediaAsset> {
      const format = checkMedia(file, new Uint8Array(await file.slice(0, 16).arrayBuffer()), category);
      const path = `media/${category}/${randomId(32)}.${format.ext}`;
      // Le type reconnu remplace celui annoncé par le navigateur.
      const body = new Blob([file], { type: format.mime });
      const sent = await bucket().upload(path, body, { contentType: format.mime, upsert: false, cacheControl: "31536000" });
      if (sent.error) {
        const error = toStudioError(sent.error);
        throw error.code === "network" ? error : new StudioError("upload_failed", `L'envoi de « ${file.name} » a été refusé par le stockage.`);
      }
      const duration = measures.durationSeconds;
      const inserted = await table()
        .insert({
          name: mediaName(file.name), category, path, mime_type: format.mime, size_bytes: file.size,
          width: measures.width || null, height: measures.height || null,
          duration_seconds: duration !== undefined && Number.isFinite(duration) ? Math.round(duration * 100) / 100 : null,
        })
        .select(COLUMNS)
        .single();
      if (inserted.error) {
        await bucket().remove([path]);
        throw toStudioError(inserted.error);
      }
      return toAsset(inserted.data as Row);
    },

    async update(id: Id, patch: { name?: string; category?: MediaCategory }): Promise<MediaAsset> {
      const clean = patch.name === undefined ? patch : { ...patch, name: patch.name.trim() };
      if (clean.name === "") throw new StudioError("invalid", "Le nom du média est obligatoire.");
      return toAsset(unwrap(await table().update(clean).eq("id", id).select(COLUMNS).single()) as Row);
    },

    async usage(path: AssetKey): Promise<{ id: Id; title: string }[]> {
      return unwrap(await client.rpc("admin_media_usage", { p_path: path }));
    },

    /** La fiche est supprimée d'abord : la base refuse si le média est encore utilisé. */
    async remove(asset: Pick<MediaAsset, "id" | "path">): Promise<{ fileRemoved: boolean }> {
      const rows = unwrap(await table().delete().eq("id", asset.id).select("id"));
      if (!rows.length) throw new StudioError("not_found", "Ce média n'existe plus.");
      const { data, error } = await bucket().remove([asset.path]);
      return { fileRemoved: !error && !!data?.length };
    },
  };
}

export type MediaRepository = ReturnType<typeof createMediaRepository>;
