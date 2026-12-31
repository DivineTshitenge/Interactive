import type { SupabaseClient } from "@supabase/supabase-js";
import { toStudioError } from "@/data/supabase/studio-repository";
import type { Id } from "@/domain/common";

export type Role = "player" | "author" | "admin";

export interface Session {
  userId: Id;
  /** Rôle issu d'une source serveur (table dédiée ou app_metadata), jamais de user_metadata. */
  role: Role;
}

export interface AuthService {
  getSession(): Promise<Session | null>;
}

/** Sans source de rôles, l'accès au Studio reste fermé. */
export const authService: AuthService = {
  getSession: async () => null,
};

export type StudioAccess =
  | { granted: true; session: Session }
  | { granted: false; reason: "unauthenticated" | "forbidden" };

/**
 * Contrôle d'accès au Studio. Refus par défaut.
 * Ce contrôle côté application sert à l'affichage ; la protection réelle
 * des données repose sur les règles RLS et les fonctions SQL de Supabase.
 */
export async function checkStudioAccess(service: AuthService = authService): Promise<StudioAccess> {
  const session = await service.getSession();
  if (!session) return { granted: false, reason: "unauthenticated" };
  if (session.role !== "admin" && session.role !== "author") return { granted: false, reason: "forbidden" };
  return { granted: true, session };
}

/**
 * Demande à PostgreSQL si le compte connecté est administrateur.
 * Le rôle vient de la table `user_roles`, qu'aucun client ne peut modifier.
 */
export function createSupabaseAuthService(client: SupabaseClient): AuthService {
  return {
    async getSession() {
      const { data } = await client.auth.getSession();
      const user = data.session?.user;
      if (!user) return null;
      if (user.is_anonymous) return { userId: user.id, role: "player" };
      const { data: isAdmin, error } = await client.rpc("is_admin");
      if (error) throw toStudioError(error);
      return { userId: user.id, role: isAdmin === true ? "admin" : "player" };
    },
  };
}
