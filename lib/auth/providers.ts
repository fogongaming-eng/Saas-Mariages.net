// Plateformes de connexion (« Se connecter avec… »). Fichier sans dépendance serveur.
// Ajouter une plateforme = renseigner ses deux variables dans .env : le bouton apparaît tout seul.
// Toutes sont gérées nativement par Better Auth (https://www.better-auth.com/docs/authentication).

export const LOGIN_PROVIDERS = [
  { id: 'google', label: 'Google', env: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'] },
  { id: 'microsoft', label: 'Microsoft', env: ['MICROSOFT_CLIENT_ID', 'MICROSOFT_CLIENT_SECRET'] },
  { id: 'apple', label: 'Apple', env: ['APPLE_CLIENT_ID', 'APPLE_CLIENT_SECRET'] },
  { id: 'facebook', label: 'Facebook', env: ['FACEBOOK_CLIENT_ID', 'FACEBOOK_CLIENT_SECRET'] },
] as const;

export type LoginProviderId = (typeof LOGIN_PROVIDERS)[number]['id'];

/** Plateformes dont les identifiants sont renseignés (jamais les valeurs elles-mêmes). */
export function enabledProviders(env: Record<string, string | undefined> = process.env): LoginProviderId[] {
  return LOGIN_PROVIDERS.filter((provider) => provider.env.every((name) => Boolean(env[name]?.trim()))).map((provider) => provider.id);
}
