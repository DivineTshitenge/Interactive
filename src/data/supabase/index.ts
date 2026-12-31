import { createSupabaseAuthService, type AuthService } from "@/services/auth/access";
import { getSupabaseClient } from "@/services/supabase/client";
import { createMediaRepository, type MediaRepository } from "./media-repository";
import { createStudioRepository, type StudioRepository } from "./studio-repository";
import { createWardrobeLibrary, type WardrobeLibrary } from "./wardrobe-library";

export interface StudioServices {
  auth: AuthService;
  studio: StudioRepository;
  media: MediaRepository;
  wardrobeLibrary: WardrobeLibrary;
}

let studio: StudioServices | null = null;

export function getStudioServices(): StudioServices | null {
  if (studio) return studio;
  const client = getSupabaseClient();
  if (!client) return null;
  studio = { auth: createSupabaseAuthService(client), studio: createStudioRepository(client), media: createMediaRepository(client), wardrobeLibrary: createWardrobeLibrary(client) };
  return studio;
}
