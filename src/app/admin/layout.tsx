import type { Metadata } from "next";
import type { ReactNode } from "react";
import { StudioShell } from "@/components/studio/studio-shell";

export const metadata: Metadata = {
  title: "Studio de création",
  robots: { index: false, follow: false },
};

/**
 * Cadre commun à toutes les routes /admin. Les pages ne contiennent aucune donnée :
 * chacune est servie par Supabase après vérification du rôle administrateur dans PostgreSQL.
 */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return <StudioShell>{children}</StudioShell>;
}
