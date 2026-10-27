import 'server-only';

import { and, eq } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { destinations } from '@/lib/db/schema';
import { accessTokenFor } from '@/lib/mailbox/gmail-api';
import { decryptSecret } from './crypto';
import { googleCredentials } from './oauth';
import { googleServicesOf, isOAuthGoogle } from './destination';

export class GoogleConnectionError extends Error {
  constructor(message: string) { super(message); }
}

export async function googleDestinationsForTeam(teamId: number, service: 'docs' | 'sheets' | 'calendar' | 'drive') {
  const rows = await db.select().from(destinations)
    .where(and(eq(destinations.teamId, teamId), eq(destinations.kind, 'google'), eq(destinations.enabled, true)));
  return rows.filter((row) => isOAuthGoogle(row.kind, row.config) && googleServicesOf(row.config).includes(service as any));
}

export async function googleAccessForDestination(teamId: number, destinationId: number, service: 'docs' | 'sheets' | 'calendar' | 'drive' | 'gmail') {
  const [destination] = await db.select().from(destinations)
    .where(and(eq(destinations.id, destinationId), eq(destinations.teamId, teamId), eq(destinations.kind, 'google'), eq(destinations.enabled, true)));
  if (!destination || !isOAuthGoogle(destination.kind, destination.config) || !googleServicesOf(destination.config).includes(service as any)) {
    throw new GoogleConnectionError(`Connectez Google avec l'accès ${service} pour continuer.`);
  }
  const credentials = googleCredentials();
  const refreshToken = destination.config.refreshTokenEnc ? decryptSecret(destination.config.refreshTokenEnc) : null;
  if (!credentials || !refreshToken) throw new GoogleConnectionError('La connexion Google doit être renouvelée.');
  const accessToken = await accessTokenFor({ ...credentials, refreshToken });
  return { accessToken, config: destination.config };
}

export async function googleAccessForTeam(teamId: number, service: 'calendar' | 'sheets' | 'docs' | 'drive' | 'gmail') {
  const rows = await db.select().from(destinations)
    .where(and(eq(destinations.teamId, teamId), eq(destinations.kind, 'google'), eq(destinations.enabled, true)));
  const destination = rows.find((row) => isOAuthGoogle(row.kind, row.config) && googleServicesOf(row.config).includes(service as any))
    ?? rows.find((row) => isOAuthGoogle(row.kind, row.config));
  if (!destination) throw new GoogleConnectionError('Connectez Google pour continuer.');
  const credentials = googleCredentials();
  const refreshToken = destination.config.refreshTokenEnc ? decryptSecret(destination.config.refreshTokenEnc) : null;
  if (!credentials || !refreshToken) throw new GoogleConnectionError('La connexion Google doit etre renouvelee.');
  const accessToken = await accessTokenFor({ ...credentials, refreshToken });
  return { accessToken, config: destination.config };
}
