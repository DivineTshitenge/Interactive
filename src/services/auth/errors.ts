export interface AuthFailure {
  code: string;
  message: string;
}

const messages: Record<string, string> = {
  invalid_credentials: "Adresse e-mail ou mot de passe incorrect.",
  email_not_confirmed: "Confirmez d'abord votre adresse e-mail grâce au lien reçu.",
  user_already_exists: "Un compte existe déjà avec cette adresse e-mail.",
  email_exists: "Un compte existe déjà avec cette adresse e-mail.",
  weak_password: "Ce mot de passe est trop faible. Choisissez-en un plus long et plus varié.",
  same_password: "Le nouveau mot de passe doit être différent de l'ancien.",
  email_address_invalid: "Cette adresse e-mail n'est pas acceptée.",
  email_address_not_authorized: "L'envoi d'e-mails vers cette adresse n'est pas encore activé sur le service.",
  validation_failed: "Vérifiez les informations saisies.",
  over_email_send_rate_limit: "Trop d'e-mails ont été envoyés. Réessayez un peu plus tard.",
  over_request_rate_limit: "Trop de tentatives. Patientez quelques minutes avant de réessayer.",
  anonymous_provider_disabled: "Le mode invité n'est pas activé sur le service.",
  signup_disabled: "Les inscriptions sont fermées pour le moment.",
  email_provider_disabled: "La connexion par e-mail n'est pas activée sur le service.",
  otp_expired: "Ce lien a expiré ou a déjà été utilisé. Demandez-en un nouveau.",
  access_denied: "Ce lien n'est plus valable. Demandez-en un nouveau.",
  session_not_found: "Votre session a expiré. Reconnectez-vous.",
  session_expired: "Votre session a expiré. Reconnectez-vous.",
  refresh_token_not_found: "Votre session a expiré. Reconnectez-vous.",
  reauthentication_needed: "Par sécurité, reconnectez-vous avant de changer votre mot de passe.",
  current_password_required: "Saisissez votre mot de passe actuel.",
  current_password_invalid: "Le mot de passe actuel est incorrect.",
  current_password_mismatch: "Le mot de passe actuel est incorrect.",
  user_banned: "Ce compte est suspendu.",
  network: "Connexion impossible. Vérifiez votre accès à Internet et réessayez.",
  guest_backup_failed: "Impossible de mettre vos parties d'invité à l'abri. Vérifiez votre connexion et réessayez.",
  not_guest: "Cette action est réservée aux comptes invités.",
  profile_unavailable: "Le profil n'a pas pu être enregistré. Réessayez.",
  invalid_name: "Le nom doit contenir entre 2 et 40 caractères.",
};

export function isNetworkError(error: unknown): boolean {
  const e = error as { name?: string; status?: number; message?: string } | null;
  if (!e) return false;
  return e.name === "AuthRetryableFetchError" || e.status === 0 || (e.status ?? 0) >= 502 || /failed to fetch|network|load failed|fetch failed/i.test(e.message ?? "");
}

export function authFailure(code: string, fallback = "Une erreur est survenue. Réessayez."): AuthFailure {
  return { code, message: messages[code] ?? fallback };
}

export function toAuthFailure(error: unknown): AuthFailure {
  if (isNetworkError(error)) return authFailure("network");
  const e = (error ?? {}) as { code?: string; name?: string; status?: number };
  if (e.name === "AuthSessionMissingError") return authFailure("session_not_found");
  if (e.code && messages[e.code]) return authFailure(e.code);
  if (e.status === 429) return authFailure("over_request_rate_limit");
  return authFailure(e.code ?? "unknown");
}
