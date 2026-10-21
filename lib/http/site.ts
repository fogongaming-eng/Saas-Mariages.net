/**
 * Adresse publique de l'application et réglages de cookies qui en dépendent.
 * Sans dépendance serveur : utilisable dans le middleware comme dans les routes.
 */
type Env = Record<string, string | undefined>;

export function baseUrl(env: Env = process.env): string {
  return (env.BASE_URL || 'http://localhost:3000').trim().replace(/\/$/, '');
}

/**
 * Cookie « Secure » seulement quand le site est servi en https. En local (http://localhost), Safari refuse
 * d'enregistrer un cookie Secure : la connexion semblait marcher puis renvoyait à la page de connexion.
 */
export function cookieSecure(env: Env = process.env): boolean {
  return baseUrl(env).startsWith('https://');
}

/**
 * Une seule adresse pour le site. Ouvrir 127.0.0.1 quand BASE_URL dit localhost (ou l'inverse) donne deux jeux
 * de cookies : session perdue, et liaisons Google/Discord refusées au retour (« état invalide »).
 * Renvoie l'adresse corrigée, ou null si la requête est déjà sur la bonne adresse.
 */
export function canonicalUrl(requestUrl: string, env: Env = process.env): string | null {
  let wanted: URL;
  try { wanted = new URL(baseUrl(env)); } catch { return null; }
  const current = new URL(requestUrl);
  // Seulement le nom d'hôte local (127.0.0.1 ↔ localhost) : c'est lui qui sépare les cookies. Le port reste celui
  // demandé (les cookies ne dépendent pas du port, et l'application peut tourner sur un autre port en test).
  const local = (name: string) => ['localhost', '127.0.0.1', '[::1]', '0.0.0.0'].includes(name);
  if (!local(current.hostname) || !local(wanted.hostname) || current.hostname === wanted.hostname) return null;
  current.hostname = wanted.hostname;
  return current.toString();
}
