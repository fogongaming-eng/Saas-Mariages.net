import 'server-only';

import { createHash } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { destinations } from '@/lib/db/schema';
import { accessTokenFor } from '@/lib/mailbox/gmail-api';
import { decryptSecret } from './crypto';
import { googleCredentials } from './oauth';
import { googleServicesOf, isOAuthGoogle } from './destination';
import { GOOGLE_SERVICES, type GoogleService } from './services';

export class GoogleConnectionError extends Error {
  constructor(message: string) { super(message); }
}

function missingAccess(service: GoogleService) {
  return `Connectez Google avec l’accès ${GOOGLE_SERVICES[service].label} pour continuer.`;
}

export async function googleDestinationsForTeam(teamId: number, service: GoogleService) {
  const rows = await db.select().from(destinations)
    .where(and(eq(destinations.teamId, teamId), eq(destinations.kind, 'google'), eq(destinations.enabled, true)));
  return rows.filter((row) => isOAuthGoogle(row.kind, row.config) && googleServicesOf(row.config).includes(service));
}

// Jetons d'accès Google (valables une heure) gardés dix minutes : une page qui interroge Sheets et Drive, ou un tableur
// ouvert qui vérifie sa version, ne redemande pas un jeton à chaque appel. La clé change si la liaison est refaite.
type CachedToken = { token: string; until: number };
const TOKEN_TTL_MS = 10 * 60_000;
const tokenCache = ((globalThis as typeof globalThis & { __aumatlyGoogleTokens?: Map<string, CachedToken> }).__aumatlyGoogleTokens ??= new Map());

async function cachedAccessToken(destinationId: number, credentials: { clientId: string; clientSecret: string }, refreshToken: string) {
  const key = `${destinationId}:${createHash('sha256').update(refreshToken).digest('hex').slice(0, 16)}`;
  const cached = tokenCache.get(key);
  if (cached && cached.until > Date.now()) return cached.token;
  const token = await accessTokenFor({ ...credentials, refreshToken });
  tokenCache.set(key, { token, until: Date.now() + TOKEN_TTL_MS });
  return token;
}

/** Ajoute ou remplace des réglages d'un compte relié, fusionnés côté base : un drapeau posé entre-temps est conservé. */
export async function patchGoogleConfig(teamId: number, destinationId: number, patch: Record<string, string>) {
  await db.update(destinations)
    .set({ config: sql`${destinations.config} || ${JSON.stringify(patch)}::jsonb` })
    .where(and(eq(destinations.id, destinationId), eq(destinations.teamId, teamId)));
}

export async function googleAccessForDestination(teamId: number, destinationId: number, service: GoogleService) {
  const [destination] = await db.select().from(destinations).where(and(
    eq(destinations.id, destinationId), eq(destinations.teamId, teamId),
    eq(destinations.kind, 'google'), eq(destinations.enabled, true),
  )).limit(1);
  if (!destination || !isOAuthGoogle(destination.kind, destination.config) || !googleServicesOf(destination.config).includes(service)) {
    throw new GoogleConnectionError(missingAccess(service));
  }
  const credentials = googleCredentials();
  const refreshToken = destination.config.refreshTokenEnc ? decryptSecret(destination.config.refreshTokenEnc) : null;
  if (!credentials || !refreshToken) throw new GoogleConnectionError('La connexion Google doit être renouvelée.');
  const accessToken = await cachedAccessToken(destination.id, credentials, refreshToken);
  return { accessToken, config: destination.config, destinationId: destination.id };
}

export async function googleAccessForTeam(teamId: number, service: GoogleService) {
  const matches = await googleDestinationsForTeam(teamId, service);
  const destination = service === 'sheets'
    ? matches.find((row) => Boolean(row.config.spreadsheetId)) ?? matches[0]
    : matches[0];
  if (!destination) throw new GoogleConnectionError(missingAccess(service));
  return googleAccessForDestination(teamId, destination.id, service);
}
