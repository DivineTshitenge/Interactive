import type { IconName } from "@/components/ui/icon";
import { routes } from "./site";

export interface NavItem {
  href: string;
  label: string;
  icon: IconName;
}

export const mainNavigation: NavItem[] = [
  { href: routes.home, label: "Accueil", icon: "home" },
  { href: routes.stories, label: "Histoires", icon: "stories" },
  { href: routes.library, label: "Ma bibliothèque", icon: "bookmark" },
  { href: routes.wardrobe, label: "Dressing", icon: "hanger" },
  { href: routes.profile, label: "Profil", icon: "user" },
];

export function isActiveRoute(pathname: string, href: string): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/$/, "") : pathname;
  return href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`);
}
