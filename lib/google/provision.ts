import 'server-only';

import { and, eq, sql } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { destinations } from '@/lib/db/schema';
import { accessTokenFor } from '@/lib/mailbox/gmail-api';
import { decryptSecret } from './crypto';
import { googleServicesOf, isOAuthGoogle } from './destination';
import { googleCredentials, provisionFiles } from './oauth';

// Une seule création à la fois par compte relié, même si deux pages s'ouvrent ensemble.
const running = new Map<number, Promise<void>>();

/**
 * Tableur et document Aumatly créés pour chaque compte Google relié qui en manque (liaison faite avant leur création
 * automatique, ou création interrompue) : Sheets et Docs sont utilisables sans relancer la liaison. Ne lève jamais :
 * si Google refuse, la page affiche son propre message et la prochaine ouverture réessaie.
 */
export async function ensureGoogleFiles(teamId: number): Promise<void> {
  const credentials = googleCredentials();
  if (!credentials) return;
  const rows = await db.select().from(destinations)
    .where(and(eq(destinations.teamId, teamId), eq(destinations.kind, 'google'), eq(destinations.enabled, true)));
  const incomplete = rows.filter((row) => {
    if (!isOAuthGoogle(row.kind, row.config) || row.config.reconnect === 'true') return false;
    const services = googleServicesOf(row.config);
    return (services.includes('sheets') && !row.config.spreadsheetId) || (services.includes('docs') && !row.config.documentId);
  });
  await Promise.all(incomplete.map((row) => {
    const current = running.get(row.id);
    if (current) return current;
    const task = (async () => {
      const refreshToken = row.config.refreshTokenEnc ? decryptSecret(row.config.refreshTokenEnc) : null;
      if (!refreshToken) return;
      const accessToken = await accessTokenFor({ ...credentials, refreshToken });
      const files = await provisionFiles(accessToken, googleServicesOf(row.config), {
        spreadsheetId: row.config.spreadsheetId, documentId: row.config.documentId,
      });
      const patch: Record<string, string> = {};
      if (files.spreadsheetId && !row.config.spreadsheetId) patch.spreadsheetId = files.spreadsheetId;
      if (files.documentId && !row.config.documentId) patch.documentId = files.documentId;
      if (Object.keys(patch).length === 0) return;
      // Fusion côté base : un drapeau posé entre-temps (« à reconnecter ») n'est pas écrasé.
      await db.update(destinations)
        .set({ config: sql`${destinations.config} || ${JSON.stringify(patch)}::jsonb` })
        .where(and(eq(destinations.id, row.id), eq(destinations.teamId, teamId)));
    })()
      .catch(() => { console.error('Fichiers Google', 'création du tableur ou du document impossible'); })
      .finally(() => { running.delete(row.id); });
    running.set(row.id, task);
    return task;
  }));
}
