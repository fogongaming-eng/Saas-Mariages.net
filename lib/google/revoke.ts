import 'server-only';

import { eq } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { destinations, type Destination } from '@/lib/db/schema';
import { decryptSecret } from './crypto';
import { isOAuthGoogle } from './destination';
import { revokeToken } from './oauth';

/** Retire l'accès chez Google (jeton révoqué) avant d'effacer la liaison. Ne lève jamais. */
export async function revokeGoogleDestination(row: Pick<Destination, 'kind' | 'config'>): Promise<void> {
  if (!isOAuthGoogle(row.kind, row.config) || !row.config.refreshTokenEnc) return;
  const token = decryptSecret(row.config.refreshTokenEnc);
  if (token) await revokeToken(token).catch(() => false);
}

/** Suppression d'un espace : tous les comptes Google reliés perdent l'accès chez Google. */
export async function revokeTeamGoogleAccess(teamId: number): Promise<void> {
  const rows = await db.select().from(destinations).where(eq(destinations.teamId, teamId));
  await Promise.all(rows.map(revokeGoogleDestination));
}
