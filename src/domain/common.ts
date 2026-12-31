/** Identifiant stable d'une entité (UUID une fois en base). */
export type Id = string;

/**
 * Clé d'un fichier média, indépendante de l'hébergeur.
 * Exemple : "stories/rumba/cover.svg".
 * L'URL finale est calculée par `services/storage`.
 */
export type AssetKey = string;

/** Date au format ISO 8601. */
export type IsoDate = string;
