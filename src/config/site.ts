export const siteConfig = {
  name: "Interactive Stories",
  tagline: "Des histoires à vivre, de Kinshasa au reste du Congo.",
  description:
    "Interactive Stories est une plateforme de fictions interactives dont les histoires se déroulent en République démocratique du Congo.",
  locale: "fr",
} as const;

// Seules les histoires embarquées ont une page générée à la compilation.
// Celles créées dans le Studio passent par un paramètre de requête, compatible avec l'export statique.
// Liste tenue à part pour ne pas charger tout le catalogue embarqué avec les routes.
const prerendered = new Set(["les-nuits-de-matonge", "dossier-gombe", "lheritage-des-mukendi", "cap-sur-le-fleuve", "la-gardienne-du-leopard", "sapeur-malgre-lui", "coeur-de-cuivre", "les-cendres-du-kivu"]);
const q = encodeURIComponent;

export const routes = {
  home: "/",
  stories: "/histoires",
  story: (slug: string) => (prerendered.has(slug) ? `/histoires/${slug}` : `/histoire?slug=${q(slug)}`),
  reader: (slug: string) => (prerendered.has(slug) ? `/lire/${slug}` : `/lecture?slug=${q(slug)}`),
  // Paramètre de requête : compatible avec l'export statique mobile.
  chapter: (slug: string, chapterId: string) =>
    prerendered.has(slug) ? `/lire/${slug}?chapitre=${q(chapterId)}` : `/lecture?slug=${q(slug)}&chapitre=${q(chapterId)}`,
  wardrobe: "/dressing",
  library: "/ma-bibliotheque",
  shop: "/boutique",
  profile: "/profil",
  signIn: "/connexion",
  signUp: "/inscription",
  forgotPassword: "/mot-de-passe-oublie",
  newPassword: "/nouveau-mot-de-passe",
  authCallback: "/auth/confirmation",
  /** Page de connexion qui ramène ensuite à `next`. */
  signInThen: (next: string) => `/connexion?suite=${encodeURIComponent(next)}`,
  admin: "/admin",
} as const;

export const studioRoutes = {
  dashboard: "/admin",
  stories: "/admin/histoires",
  newStory: "/admin/histoires?nouvelle=1",
  story: (id: string, params: Record<string, string | undefined> = {}) => {
    const search = new URLSearchParams({ id });
    for (const [k, v] of Object.entries(params)) if (v) search.set(k, v);
    return `/admin/histoire?${search}`;
  },
  characters: "/admin/personnages",
  media: "/admin/mediatheque",
  wardrobe: "/admin/dressing",
  categories: "/admin/categories",
  preview: (id: string, chapterId?: string, sceneId?: string, nodeId?: string) =>
    `/admin/apercu?id=${q(id)}${chapterId ? `&chapitre=${q(chapterId)}` : ""}${sceneId ? `&scene=${q(sceneId)}` : ""}${nodeId ? `&bloc=${q(nodeId)}` : ""}`,
} as const;
