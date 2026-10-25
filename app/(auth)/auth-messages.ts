// Messages d'erreur de connexion compréhensibles par un prestataire (codes renvoyés par Better Auth).

export const AUTH_MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: 'E-mail ou mot de passe incorrect.',
  USER_ALREADY_EXISTS: 'Un compte existe déjà avec cette adresse. Connectez-vous ou réinitialisez votre mot de passe.',
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'Un compte existe déjà avec cette adresse. Connectez-vous ou réinitialisez votre mot de passe.',
  PASSWORD_TOO_SHORT: 'Le mot de passe doit contenir au moins 10 caractères.',
  PASSWORD_TOO_LONG: 'Le mot de passe est trop long (100 caractères maximum).',
  PASSWORD_COMPROMISED: 'Ce mot de passe figure dans une fuite de données connue. Choisissez-en un autre.',
  INVALID_EMAIL: 'Adresse e-mail invalide.',
  INVALID_ORIGIN: 'Connexion refusée depuis cette adresse. Ouvrez Aumatly depuis son adresse habituelle, puis réessayez.',
  MISSING_OR_NULL_ORIGIN: 'Connexion refusée depuis cette adresse. Ouvrez Aumatly depuis son adresse habituelle, puis réessayez.',
  INVALID_TOKEN: 'Ce lien a expiré ou a déjà servi. Demandez-en un nouveau.',
  TOKEN_EXPIRED: 'Ce lien a expiré ou a déjà servi. Demandez-en un nouveau.',
};

export function messageFor(error: { code?: string; status?: number; message?: string } | null | undefined, fallback: string) {
  if (!error) return null;
  if (error.status === 429) return 'Trop d’essais en peu de temps. Patientez quelques minutes, puis réessayez.';
  if (error.code && AUTH_MESSAGES[error.code]) return AUTH_MESSAGES[error.code];
  // Serveur injoignable ou en panne : le dire, plutôt qu'un « réessayez » qui laisse croire à une erreur de saisie.
  if (!error.status || error.status >= 500) return 'Le service ne répond pas pour le moment. Réessayez dans un instant.';
  return fallback;
}
