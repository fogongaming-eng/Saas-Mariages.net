import 'server-only';

import { hostname, networkInterfaces } from 'node:os';

// Aumatly tourne sur l'ordinateur du prestataire : les autres appareils de l'équipe (téléphone, tablette en cuisine) le
// joignent par l'adresse de cet ordinateur sur le réseau local (même Wi-Fi). Seules les adresses privées de cette machine
// sont reconnues : rien n'est ouvert vers Internet.

const PRIVATE = [/^10\./, /^192\.168\./, /^172\.(1[6-9]|2\d|3[01])\./];

export function appBaseUrl(): string {
  return (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
}

const isLocalhost = (url: string) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(url);

/** Adresses de cet ordinateur sur le réseau local, au port d'Aumatly (ex. http://192.168.1.104:3000). */
export function localNetworkUrls(): string[] {
  const base = new URL(appBaseUrl());
  const port = base.port ? `:${base.port}` : '';
  const addresses = Object.values(networkInterfaces()).flat()
    .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry) && entry!.family === 'IPv4' && !entry!.internal && PRIVATE.some((range) => range.test(entry!.address)))
    .map((entry) => `${base.protocol}//${entry.address}${port}`);
  const name = hostname().toLowerCase();
  const mdns = name.endsWith('.local') ? [`${base.protocol}//${name}${port}`] : [];
  return [...new Set([...addresses, ...mdns])];
}

/** Adresse à donner aux autres membres : l'adresse publique si Aumatly en a une, sinon celle du réseau local. */
export function shareableAppUrl(): string {
  const base = appBaseUrl();
  if (!isLocalhost(base)) return base;
  return localNetworkUrls()[0] ?? base;
}

/**
 * Adresse du portail unifié (porte d'entrée devant OpenWebUI, docs/ARCHITECTURE_MIGRATION_AUMATLY.md), posée par
 * « Démarrer Aumatly » quand AUMATLY_PORTAIL_UNIFIE=1 : la connexion et les modifications y arrivent avec cette origine.
 */
export function portailOrigins(env: Record<string, string | undefined> = process.env): string[] {
  const declarees = env.AUMATLY_PORTAIL_ORIGINE?.trim()
    // Par défaut, en portail unifié : l'adresse locale de la porte d'entrée (celle que donne « Démarrer Aumatly »).
    || (env.AUMATLY_PORTAIL_UNIFIE?.trim() === '1' ? `http://localhost:${env.AUMATLY_PORTAIL_WEB_PORT?.trim() || '8080'}` : '');
  return declarees.split(',').map((url) => url.trim().replace(/\/$/, '')).filter((url) => /^https?:\/\/[^/\s]+$/i.test(url));
}

/**
 * Portail unifié : où revenir après « Continuer avec Google » lancé depuis la porte d'entrée (8 déc. 2026 : le
 * fondateur atterrissait sur l'ancienne interface). La porte pose `x-forwarded-host` ; à défaut, l'en-tête Referer.
 * Seule une origine déclarée du portail (portailOrigins) est rendue : jamais une adresse venue d'ailleurs.
 */
export function origineRetourPortail(
  entetes: { forwardedHost?: string | null; forwardedProto?: string | null; referer?: string | null },
  env: Record<string, string | undefined> = process.env,
): string | null {
  const declarees = portailOrigins(env).map((url) => new URL(url).origin);
  if (!declarees.length) return null;
  const candidates: string[] = [];
  const hote = entetes.forwardedHost?.split(',')[0]?.trim();
  if (hote) candidates.push(`${entetes.forwardedProto?.split(',')[0]?.trim() || 'http'}://${hote}`);
  if (entetes.referer) candidates.push(entetes.referer);
  for (const candidate of candidates) {
    try {
      const origine = new URL(candidate).origin;
      if (declarees.includes(origine)) return origine;
    } catch { /* adresse invalide : candidate suivante */ }
  }
  return null;
}

/** Origines acceptées pour se connecter : l'adresse d'Aumatly, celles de cet ordinateur sur le réseau local, le portail. */
export function trustedAppOrigins(): string[] {
  return [appBaseUrl(), ...localNetworkUrls(), ...portailOrigins()];
}
