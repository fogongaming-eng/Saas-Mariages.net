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

export async function googleDestinationsForTeam(teamId: number, service: 'calendar' | 'sheets') {
  const rows = await db.select().from(destinations)
    .where(and(eq(destinations.teamId, teamId), eq(destinations.kind, 'google'), eq(destinations.enabled, true)));
  return rows.filter((row) => isOAuthGoogle(row.kind, row.config) && googleServicesOf(row.config).includes(service));
}

export async function googleAccessForDestination(teamId: number, destinationId: number, service: 'calendar' | 'sheets') {
  const [destination] = await db.select().from(destinations).where(and(
    eq(destinations.id, destinationId), eq(destinations.teamId, teamId),
    eq(destinations.kind, 'google'), eq(destinations.enabled, true),
  )).limit(1);
  if (!destination || !isOAuthGoogle(destination.kind, destination.config) || !googleServicesOf(destination.config).includes(service)) {
    throw new GoogleConnectionError(`Connectez Google avec l’accès ${service === 'calendar' ? 'Agenda' : 'Sheets'} pour continuer.`);
  }
  const credentials = googleCredentials();
  const refreshToken = destination.config.refreshTokenEnc ? decryptSecret(destination.config.refreshTokenEnc) : null;
  if (!credentials || !refreshToken) throw new GoogleConnectionError('La connexion Google doit être renouvelée.');
  const accessToken = await accessTokenFor({ ...credentials, refreshToken });
  return { accessToken, config: destination.config, destinationId: destination.id };
}

export async function googleAccessForTeam(teamId: number, service: 'calendar' | 'sheets') {
  const matches = await googleDestinationsForTeam(teamId, service);
  const destination = service === 'sheets'
    ? matches.find((row) => Boolean(row.config.spreadsheetId)) ?? matches[0]
    : matches[0];
  if (!destination) throw new GoogleConnectionError(`Connectez Google avec l’accès ${service === 'calendar' ? 'Agenda' : 'Sheets'} pour continuer.`);
  return googleAccessForDestination(teamId, destination.id, service);
}
