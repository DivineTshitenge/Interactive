import type { SupabaseClient } from "@supabase/supabase-js";
import type { Id, IsoDate } from "@/domain/common";
import type { Category } from "@/domain/story";
import { isNetworkError } from "@/services/auth/errors";
import type { SaveOutcome } from "@/studio/autosave";
import { normalizeStory, slugify, type EditorialStatus, type StudioListing, type StudioStory } from "@/studio/model";

export class StudioError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = "StudioError";
  }
}

const messages: Record<string, string> = {
  admin_required: "Votre compte n'a plus les droits d'administration.",
  slug_locked: "L'adresse d'une histoire déjà publiée ne peut plus changer.",
  story_incomplete: "L'histoire est incomplète : vérifiez le synopsis, la ville, la couverture, les catégories et les chapitres.",
  story_not_found: "Cette histoire n'existe plus.",
  too_many_items: "Trop de personnages ou de chapitres dans cette histoire.",
  media_in_use: "Ce média est utilisé par une histoire. Retirez-le d'abord.",
  invalid_payload: "Les données envoyées sont invalides.",
};

export function toStudioError(error: unknown): StudioError {
  if (error instanceof StudioError) return error;
  const e = (error ?? {}) as { code?: string; message?: string };
  const message = e.message ?? "";
  if (messages[message]) return new StudioError(message, messages[message]);
  if (isNetworkError(error)) return new StudioError("network", "Connexion impossible. Vérifiez votre accès à Internet.");
  if (e.code === "PGRST202" || e.code === "PGRST205" || e.code === "42883" || e.code === "42P01") {
    return new StudioError("not_installed", "Les tables du Studio ne sont pas encore installées dans Supabase.");
  }
  if (e.code === "42501") return new StudioError("admin_required", messages.admin_required);
  if (e.code === "23505") return new StudioError("duplicate", message.includes("slug") ? "Cette adresse est déjà utilisée." : "Cet élément existe déjà.");
  if (e.code === "23503" || e.code === "23001") return new StudioError("in_use", "Cet élément est encore utilisé par une histoire.");
  if (e.code === "23514" || e.code === "22P02" || e.code === "22003") return new StudioError("invalid", "Une valeur est invalide ou trop longue.");
  return new StudioError(e.code || "unknown", "L'opération n'a pas abouti. Réessayez.");
}

export const describeStudioError = (error: unknown) => toStudioError(error).message;

export function unwrap<T>({ data, error }: { data: T; error: unknown }): NonNullable<T> {
  if (error) throw toStudioError(error);
  return data as NonNullable<T>;
}

export interface ActivityEntry {
  id: number;
  actorName: string;
  action: string;
  entityType: "story" | "category" | "media";
  entityId: string;
  entityLabel: string;
  createdAt: IsoDate;
}

export interface Dashboard {
  stories: number;
  chapters: number;
  characters: number;
  players: number;
  guestPlayers: number;
  activePlayers: number;
  byStatus: Record<EditorialStatus, number>;
  upcoming: number;
  playersByStory: Record<Id, number>;
  activity: ActivityEntry[];
}

export type StudioCategory = Category & { position: number };

interface ActivityRow { id: number; actor_name: string; action: string; entity_type: ActivityEntry["entityType"]; entity_id: string; entity_label: string; created_at: string }

/** Accès aux données du Studio. Chaque appel est autorisé côté serveur par PostgreSQL. */
export function createStudioRepository(client: SupabaseClient) {
  const rpc = async <T>(name: string, args?: Record<string, unknown>) => unwrap<T>((await client.rpc(name, args)) as { data: T; error: unknown });

  return {
    async dashboard(): Promise<Dashboard> {
      const data = await rpc<Omit<Dashboard, "activity"> & { activity: ActivityRow[] }>("admin_dashboard");
      return {
        ...data,
        activity: data.activity.map((a) => ({ id: a.id, actorName: a.actor_name, action: a.action, entityType: a.entity_type, entityId: a.entity_id, entityLabel: a.entity_label, createdAt: a.created_at })),
      };
    },
    listStories: () => rpc<StudioListing>("admin_list_stories"),
    async getStory(id: Id): Promise<StudioStory | null> {
      const doc = await rpc<StudioStory | null>("admin_get_story", { p_id: id });
      return doc ? normalizeStory(doc) : null;
    },
    saveStory: (doc: StudioStory, expectedRevision: number) => rpc<SaveOutcome>("admin_save_story", { p_story: doc, p_expected_revision: expectedRevision }),
    async createStory(doc: StudioStory): Promise<StudioStory> {
      const result = await rpc<SaveOutcome>("admin_save_story", { p_story: doc, p_expected_revision: 0 });
      if (result.status !== "saved") throw new StudioError("duplicate", "Cet élément existe déjà.");
      return { ...doc, revision: result.revision, updatedAt: result.updatedAt };
    },
    async setStatus(id: Id, status: EditorialStatus, expectedRevision: number): Promise<StudioStory | null> {
      const result = await rpc<{ status: string; story?: StudioStory }>("admin_set_story_status", { p_id: id, p_status: status, p_expected_revision: expectedRevision });
      return result.status === "saved" && result.story ? normalizeStory(result.story) : null;
    },
    async importStory(doc: StudioStory, publishedAt: IsoDate): Promise<boolean> {
      const result = await rpc<{ status: string }>("admin_import_story", { p_story: doc, p_published_at: publishedAt });
      return result.status === "saved";
    },
    deleteStory: (id: Id) => rpc<boolean>("admin_delete_story", { p_id: id }),

    async listCategories(): Promise<StudioCategory[]> {
      return unwrap(await client.from("categories").select("id,slug,label,position").order("position"));
    },
    async createCategory(label: string, position: number): Promise<StudioCategory> {
      const slug = slugify(label, 50);
      if (!slug) throw new StudioError("invalid", "Donnez un nom à la catégorie.");
      return unwrap(await client.from("categories").insert({ id: slug, slug, label: label.trim(), position }).select("id,slug,label,position").single());
    },
    async updateCategory(id: Id, patch: Partial<Pick<StudioCategory, "label" | "position">>): Promise<void> {
      const rows = unwrap(await client.from("categories").update(patch).eq("id", id).select("id"));
      if (!rows.length) throw new StudioError("not_found", "Catégorie introuvable.");
    },
    async deleteCategory(id: Id): Promise<void> {
      const rows = unwrap(await client.from("categories").delete().eq("id", id).select("id"));
      if (!rows.length) throw new StudioError("not_found", "Catégorie introuvable.");
    },
  };
}

export type StudioRepository = ReturnType<typeof createStudioRepository>;
