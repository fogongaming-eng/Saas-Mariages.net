import 'server-only';

import { and, desc, eq, or } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { driveItems } from '@/lib/db/schema';
import { indexCreatedFile } from '@/lib/drive/index-service';
import { GoogleConnectionError, googleAccessForDestination, googleDestinationsForTeam } from './connection';
import { createDriveFile, driveRequest, ensureDriveFolder } from './drive-api';
import { GoogleSheetsError } from './spreadsheets';

export const SPREADSHEET_MIME = 'application/vnd.google-apps.spreadsheet';
const MAX_LISTED = 500;

export type SpreadsheetEntry = {
  id: string;
  name: string;
  modifiedAt: string | null;
  /** Propriétaire quand le tableur est partagé par quelqu'un d'autre ; `null` s'il appartient au compte relié. */
  owner: string | null;
  lastEditor: string | null;
  starred: boolean;
};
export type SpreadsheetList = { items: SpreadsheetEntry[]; live: boolean; notice: string | null };

type DriveListing = {
  nextPageToken?: string;
  files?: { id: string; name: string; modifiedTime?: string; starred?: boolean; ownedByMe?: boolean; owners?: { displayName?: string }[]; lastModifyingUser?: { displayName?: string; me?: boolean } }[];
};

/** Le compte Google qui ouvre les tableurs dans Aumatly (celui du tableur Aumatly), pour lister et créer avec le même. */
async function sheetsAccount(teamId: number) {
  const rows = await googleDestinationsForTeam(teamId, 'sheets');
  const destination = rows.find((row) => row.config.spreadsheetId) ?? rows[0];
  if (!destination) throw new GoogleConnectionError('Connectez Google pour ouvrir vos tableurs dans Aumatly.');
  return destination;
}

/**
 * Tous les tableurs Google du compte relié, tels qu'ils sont maintenant dans Drive : les siens et ceux partagés avec lui,
 * les plus récemment modifiés d'abord. Si Drive ne répond pas, l'index local des fichiers prend le relais.
 */
export async function listSpreadsheets(teamId: number): Promise<SpreadsheetList> {
  try {
    const destination = await sheetsAccount(teamId);
    const { accessToken } = await googleAccessForDestination(teamId, destination.id, 'drive');
    const items: SpreadsheetEntry[] = [];
    let pageToken: string | undefined;
    do {
      const params = new URLSearchParams({
        q: `mimeType = '${SPREADSHEET_MIME}' and trashed = false`,
        orderBy: 'modifiedTime desc',
        pageSize: '200',
        fields: 'nextPageToken,files(id,name,modifiedTime,starred,ownedByMe,owners(displayName),lastModifyingUser(displayName,me))',
        supportsAllDrives: 'true',
        includeItemsFromAllDrives: 'true',
      });
      if (pageToken) params.set('pageToken', pageToken);
      const page = await driveRequest<DriveListing>(accessToken, `files?${params.toString()}`);
      for (const file of page.files ?? []) {
        items.push({
          id: file.id,
          name: file.name || 'Tableur sans titre',
          modifiedAt: file.modifiedTime ?? null,
          owner: file.ownedByMe === false ? file.owners?.[0]?.displayName ?? 'un autre compte' : null,
          lastEditor: file.lastModifyingUser?.me ? 'vous' : file.lastModifyingUser?.displayName ?? null,
          starred: Boolean(file.starred),
        });
      }
      pageToken = page.nextPageToken;
    } while (pageToken && items.length < MAX_LISTED);
    return { items, live: true, notice: null };
  } catch (error) {
    if (error instanceof GoogleConnectionError && !(await googleDestinationsForTeam(teamId, 'sheets')).length) return { items: [], live: false, notice: null };
    const rows = await db.select({ googleId: driveItems.googleId, name: driveItems.name, modifiedAt: driveItems.modifiedAt }).from(driveItems)
      .where(and(eq(driveItems.teamId, teamId), eq(driveItems.trashed, false), or(eq(driveItems.kind, 'sheet'), eq(driveItems.mimeType, SPREADSHEET_MIME))))
      .orderBy(desc(driveItems.modifiedAt)).limit(200);
    return {
      items: rows.filter((row) => /^[A-Za-z0-9_-]{10,200}$/.test(row.googleId)).map((row) => ({
        id: row.googleId, name: row.name, modifiedAt: row.modifiedAt?.toISOString() ?? null, owner: null, lastEditor: null, starred: false,
      })),
      live: false,
      notice: error instanceof GoogleConnectionError
        ? 'Pour voir tous vos tableurs, complétez la liaison Google (accès Google Drive) depuis Paramètres › Connexions.'
        : 'Google Drive ne répond pas : voici la dernière liste connue de vos tableurs.',
    };
  }
}

/**
 * Crée un tableur Google vide au nom du prestataire, rangé dans son dossier « Aumatly » de Drive (ou à la racine si
 * Drive n'est pas accessible), et l'ajoute aussitôt aux fichiers d'Aumatly. Renvoie son identifiant.
 */
export async function createSpreadsheet(teamId: number, name: string): Promise<string> {
  const destination = await sheetsAccount(teamId);
  const title = name.trim().slice(0, 200) || 'Tableur sans titre';
  try {
    const { accessToken } = await googleAccessForDestination(teamId, destination.id, 'drive');
    const folder = await ensureDriveFolder(accessToken, 'Aumatly');
    const file = await createDriveFile(accessToken, title, SPREADSHEET_MIME, folder.id);
    await indexCreatedFile(teamId, { id: file.id, name: file.name ?? title, mimeType: SPREADSHEET_MIME, parents: [folder.id], modifiedTime: new Date().toISOString() }, folder.id).catch(() => undefined);
    return file.id;
  } catch (error) {
    if (error instanceof GoogleConnectionError && !/Drive/.test(error.message)) throw error;
    const { accessToken } = await googleAccessForDestination(teamId, destination.id, 'sheets');
    const response = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
      method: 'POST',
      headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ properties: { title } }),
      signal: AbortSignal.timeout(15_000),
    }).catch(() => null);
    const created = response?.ok ? await response.json().catch(() => null) as { spreadsheetId?: unknown } | null : null;
    if (typeof created?.spreadsheetId !== 'string') throw new GoogleSheetsError('Google Sheets n’a pas créé le tableur. Réessayez dans un instant.');
    return created.spreadsheetId;
  }
}
