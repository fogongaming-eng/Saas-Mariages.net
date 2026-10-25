/**
 * Adresse publique d'Aumatly et adresses acceptées pour se connecter.
 * Sans dépendance serveur : utilisable dans le middleware comme dans les routes.
 */
type Env = Record<string, string | undefined>;

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]', '::1', '0.0.0.0']);

/** Adresse publique du site, sans barre finale (BASE_URL ; http://localhost:3000 en local). */
export function siteUrl(env: Env = process.env): string {
  return (env.BASE_URL || 'http://localhost:3000').trim().replace(/\/+$/, '');
}

/** Cookies « Secure » seulement quand le site est servi en https (Safari les refuse en http://localhost). */
export function secureCookies(env: Env = process.env): boolean {
  return siteUrl(env).startsWith('https://');
}

export function isLoopbackHostname(hostname: string): boolean {
  return LOOPBACK.has(hostname.toLowerCase());
}

/** Adresse IPv4 d'un réseau privé (box, partage de connexion, émulateur Android 10.0.2.2). */
export function isPrivateIPv4(hostname: string): boolean {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hostname);
  if (!match) return false;
  const [a, b, c, d] = match.slice(1).map(Number);
  if ([a, b, c, d].some((part) => part > 255)) return false;
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/**
 * Origines (protocole + hôte + port) depuis lesquelles on peut se connecter.
 * - Toujours : l'adresse publique (BASE_URL) et celles listées dans AUTH_TRUSTED_ORIGINS (séparées par des virgules).
 * - Sur Vercel : l'adresse de ce déploiement (essais avant mise en ligne).
 * - En développement seulement : ce poste (localhost, 127.0.0.1) et le réseau local, pour essayer depuis un
 *   téléphone ou l'émulateur Android. Jamais en production.
 */
export function isTrustedOrigin(origin: string | null | undefined, env: Env = process.env): boolean {
  if (!origin) return false;
  let url: URL;
  try { url = new URL(origin); } catch { return false; }
  if (url.origin === new URL(siteUrl(env)).origin) return true;
  const listed = (env.AUTH_TRUSTED_ORIGINS ?? '').split(',').map((entry) => entry.trim().replace(/\/+$/, '')).filter(Boolean);
  if (listed.includes(url.origin)) return true;
  const vercelHosts = [env.VERCEL_URL, env.VERCEL_BRANCH_URL, env.VERCEL_PROJECT_PRODUCTION_URL].filter(Boolean);
  if (url.protocol === 'https:' && vercelHosts.includes(url.host)) return true;
  if (env.NODE_ENV === 'production') return false;
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  const hostname = url.hostname.toLowerCase();
  return isLoopbackHostname(hostname) || isPrivateIPv4(hostname) || /^[a-z0-9-]+\.local$/.test(hostname);
}

/**
 * Une seule adresse pour ce poste : ouvrir 127.0.0.1 quand BASE_URL dit localhost (ou l'inverse) crée deux jeux
 * de cookies (session perdue) et fait échouer le retour de Google (« état invalide »).
 * `host` est l'en-tête Host de la requête : c'est l'adresse réellement tapée (l'URL vue par le serveur porte
 * parfois son adresse d'écoute, 0.0.0.0). Renvoie l'adresse corrigée, ou null si la requête est déjà au bon
 * endroit. Le port demandé est conservé.
 */
export function loopbackRedirect(requestUrl: string, host: string | null, env: Env = process.env): string | null {
  let wanted: URL;
  let current: URL;
  try {
    wanted = new URL(siteUrl(env));
    current = new URL(requestUrl);
    if (host) {
      const typed = new URL(`${current.protocol}//${host}`);
      current.hostname = typed.hostname;
      current.port = typed.port;
    }
  } catch {
    return null;
  }
  if (!isLoopbackHostname(current.hostname) || !isLoopbackHostname(wanted.hostname)) return null;
  if (current.hostname === wanted.hostname) return null;
  current.hostname = wanted.hostname;
  return current.toString();
}
