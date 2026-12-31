import { localRepositories } from "./local";
import type { Repositories } from "./repositories";

/**
 * Point unique de sélection de la source de données.
 * Remplacer ici par l'implémentation Supabase lorsqu'elle existera.
 */
export const repositories: Repositories = localRepositories;

export const isDemoContent = repositories.source === "demo";

export type { Repositories, WardrobeCatalog } from "./repositories";
