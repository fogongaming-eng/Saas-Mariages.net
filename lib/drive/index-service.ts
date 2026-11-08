import 'server-only';

import { and, asc, count, eq, ilike, inArray, isNull, lt, ne, or, sql } from 'drizzle-orm';

import { db } from '@/lib/db/drizzle';
import { destinations, driveItems, driveSyncState, type NewDriveItem } from '@/lib/db/schema';
import { googleAccessForTeam } from '@/lib/google/connection';
import { googleServicesOf, isOAuthGoogle } from '@/lib/google/destination';
import { driveRequest, GoogleDriveApiError } from '@/lib/google/drive-api';
import { GALAXY_LIMIT } from '@/lib/drive/galaxy';
import { driveErrorMessage } from '@/lib/drive/messages';
import type { DriveGalaxyData, DriveIndexItem, DriveIndexStatus, DriveSyncSummary } from '@/lib/drive/types';

const FOLDER_MIME = 'application/vnd.google-apps.folder';
const FILE_FIELDS = 'id,name,mimeType,webViewLink,parents,modifiedTime,trashed,size,quotaBytesUsed,hasThumbnail,owners(displayName,me),lastModifyingUser(displayName,me)';
/**
 * Version de l'index. 2 (1er nov. 2026) : poids, propriétaire, dernier auteur, miniatures, vidéos et présentations.
 * Un index plus ancien est relu en entier : il récupère aussi les fichiers qu'une lecture précédente n'avait pas vus
 * (index commencé avant l'accès complet à Drive, puis tenu à jour par les seuls changements).
 */
export const INDEX_FORMAT = 2;
const MAX_FILES = 10000;
const BATCH = 200;
/** Éléments listés au plus par dossier (la recherche trouve le reste). */
export const FOLDER_LIMIT = 2000;
const BACKGROUND_EVERY_MS = 10 * 60_000;
const AFTER_ERROR_MS = 30 * 60_000;

type GoogleUser = { displayName?: string; me?: boolean };
type GoogleFile = {
  id: string;
  name: string;
  mimeType?: string;
  webViewLink?: string;
  parents?: string[];
  modifiedTime?: string;
  trashed?: boolean;
  size?: string;
  quotaBytesUsed?: string;
  hasThumbnail?: boolean;
  owners?: GoogleUser[];
  lastModifyingUser?: GoogleUser;
};

type ChangesResponse = {
  nextPageToken?: string;
  newStartPageToken?: string;
  changes?: { fileId: string; removed?: boolean; file?: GoogleFile }[];
};

/** Sorte de fichier (couleur et icône) d'après son type. */
export function kindOf(mime?: string | null): string {
  if (!mime) return 'other';
  if (mime === FOLDER_MIME) return 'folder';
  if (mime.includes('spreadsheet') || mime.includes('excel') || mime === 'text/csv') return 'sheet';
  if (mime.includes('presentation') || mime.includes('powerpoint')) return 'slides';
  if (mime === 'application/vnd.google-apps.document' || mime.includes('word') || mime.startsWith('text/')) return 'doc';
  if (mime.includes('pdf')) return 'pdf';
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  return 'other';
}

/** Poids en octets : `size` (fichiers importés), sinon l'espace compté par Google ; inconnu pour un fichier Google. */
function bytesOf(file: GoogleFile): number | null {
  for (const value of [file.size, file.quotaBytesUsed]) {
    const parsed = Number(value);
    if (value !== undefined && Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return null;
}

function toRow(teamId: number, f: GoogleFile, syncedAt: Date): NewDriveItem {
  const kind = kindOf(f.mimeType);
  return {
    teamId,
    googleId: f.id,
    parentGoogleId: f.parents?.[0] ?? null,
    name: f.name,
    kind,
    mimeType: f.mimeType ?? null,
    webViewLink: f.webViewLink ?? null,
    trashed: Boolean(f.trashed),
    modifiedAt: f.modifiedTime ? new Date(f.modifiedTime) : null,
    size: kind === 'folder' ? null : bytesOf(f),
    ownerName: f.owners?.[0]?.displayName ?? null,
    ownedByMe: f.owners ? f.owners.some((owner) => owner.me === true) : null,
    modifiedBy: f.lastModifyingUser?.displayName ?? null,
    hasThumbnail: kind !== 'folder' && Boolean(f.hasThumbnail),
    syncedAt,
  };
}

async function upsertFiles(teamId: number, files: GoogleFile[], syncedAt: Date) {
  const unique = Array.from(new Map(files.map((f) => [f.id, f])).values());
  for (let i = 0; i < unique.length; i += BATCH) {
    const rows = unique.slice(i, i + BATCH).map((f) => toRow(teamId, f, syncedAt));
    if (rows.length === 0) continue;
    await db
      .insert(driveItems)
      .values(rows)
      .onConflictDoUpdate({
        target: [driveItems.teamId, driveItems.googleId],
        set: {
          parentGoogleId: sql`excluded.parent_google_id`,
          name: sql`excluded.name`,
          kind: sql`excluded.kind`,
          mimeType: sql`excluded.mime_type`,
          webViewLink: sql`excluded.web_view_link`,
          trashed: sql`excluded.trashed`,
          modifiedAt: sql`excluded.modified_at`,
          size: sql`excluded.size`,
          ownerName: sql`excluded.owner_name`,
          ownedByMe: sql`excluded.owned_by_me`,
          modifiedBy: sql`excluded.modified_by`,
          hasThumbnail: sql`excluded.has_thumbnail`,
          syncedAt: sql`excluded.synced_at`,
        },
      });
  }
}

async function saveState(
  teamId: number,
  patch: { pageToken?: string | null; lastSyncAt?: Date | null; lastError?: string | null; format?: number },
) {
  await db
    .insert(driveSyncState)
    .values({ teamId, ...patch })
    .onConflictDoUpdate({ target: driveSyncState.teamId, set: patch });
}

async function fullSync(teamId: number, accessToken: string): Promise<DriveSyncSummary> {
  const started = new Date();
  const start = await driveRequest<{ startPageToken: string }>(accessToken, 'changes/startPageToken');
  let pageToken: string | undefined;
  let total = 0;
  do {
    const params = new URLSearchParams({
      q: 'trashed = false',
      pageSize: '1000',
      // Les dossiers, puis les fichiers du plus récent au plus ancien : au-delà de la limite, ce sont les plus vieux
      // fichiers qui manquent, jamais un dossier.
      orderBy: 'folder,modifiedTime desc',
      fields: `nextPageToken,files(${FILE_FIELDS})`,
    });
    if (pageToken) params.set('pageToken', pageToken);
    const res = await driveRequest<{ nextPageToken?: string; files?: GoogleFile[] }>(
      accessToken,
      `files?${params.toString()}`,
    );
    const files = res.files ?? [];
    total += files.length;
    await upsertFiles(teamId, files, started);
    pageToken = res.nextPageToken;
  } while (pageToken && total < MAX_FILES);

  // Listing complet : ce qui n'a pas été revu n'existe plus (ou a été mis à la corbeille).
  if (!pageToken) {
    await db
      .update(driveItems)
      .set({ trashed: true })
      .where(and(eq(driveItems.teamId, teamId), lt(driveItems.syncedAt, started)));
  }

  await saveState(teamId, {
    pageToken: start.startPageToken,
    lastSyncAt: new Date(),
    lastError: null,
    format: INDEX_FORMAT,
  });
  return { mode: 'full', count: total };
}

async function incrementalSync(
  teamId: number,
  accessToken: string,
  savedToken: string,
): Promise<DriveSyncSummary> {
  const now = new Date();
  let current: string | undefined = savedToken;
  let newToken: string | undefined;
  let changed = 0;

  while (current) {
    const params = new URLSearchParams({
      pageToken: current,
      pageSize: '200',
      includeRemoved: 'true',
      fields: `nextPageToken,newStartPageToken,changes(fileId,removed,file(${FILE_FIELDS}))`,
    });
    const res: ChangesResponse = await driveRequest<ChangesResponse>(
      accessToken,
      `changes?${params.toString()}`,
    );
    const live: GoogleFile[] = [];
    const gone: string[] = [];
    for (const change of res.changes ?? []) {
      if (change.removed || !change.file || change.file.trashed) gone.push(change.fileId);
      else live.push(change.file);
    }
    if (live.length) await upsertFiles(teamId, live, now);
    if (gone.length) {
      await db
        .update(driveItems)
        .set({ trashed: true })
        .where(and(eq(driveItems.teamId, teamId), inArray(driveItems.googleId, gone)));
    }
    changed += live.length + gone.length;
    if (res.newStartPageToken) {
      newToken = res.newStartPageToken;
      break;
    }
    current = res.nextPageToken;
  }

  await saveState(teamId, {
    pageToken: newToken ?? savedToken,
    lastSyncAt: new Date(),
    lastError: null,
  });
  return { mode: 'incremental', count: changed };
}

export async function syncDriveIndex(
  teamId: number,
  options: { full?: boolean } = {},
): Promise<DriveSyncSummary> {
  const access = await googleAccessForTeam(teamId, 'drive');
  const [state] = await db.select().from(driveSyncState).where(eq(driveSyncState.teamId, teamId)).limit(1);
  const savedToken = state?.pageToken ?? null;
  const current = (state?.format ?? 0) >= INDEX_FORMAT;

  try {
    if (savedToken && current && !options.full) {
      try {
        return await incrementalSync(teamId, access.accessToken, savedToken);
      } catch (caught) {
        // 410 : jeton expiré -> on repart d'une synchro complète.
        if (!(caught instanceof GoogleDriveApiError && caught.status === 410)) throw caught;
      }
    }
    return await fullSync(teamId, access.accessToken);
  } catch (caught) {
    // Gardé tel qu'on l'affichera : lisible, jamais un message technique brut.
    await saveState(teamId, { lastError: driveErrorMessage(caught, 'Synchronisation impossible.') });
    throw caught;
  }
}

/** Relit le Drive si l'index date de plus de `maxAgeMs` (ou n'est plus au format du code) ; sinon ne fait rien. */
export async function refreshDriveIndexIfStale(teamId: number, maxAgeMs: number, now = Date.now()): Promise<DriveSyncSummary | null> {
  const [state] = await db.select().from(driveSyncState).where(eq(driveSyncState.teamId, teamId)).limit(1);
  const fresh = state?.lastSyncAt && now - state.lastSyncAt.getTime() < maxAgeMs && (state.format ?? 0) >= INDEX_FORMAT;
  return fresh ? null : syncDriveIndex(teamId);
}

const lastBackgroundRun = new Map<number, { at: number; failed: boolean }>();

/** Passage de fond : l'index de chaque compte qui a accordé Drive est tenu à jour (toutes les 10 minutes au plus). */
export async function syncAllDriveIndexes(now = Date.now()): Promise<{ teamId: number; ok: boolean }[]> {
  const rows = await db.select({ teamId: destinations.teamId, kind: destinations.kind, config: destinations.config })
    .from(destinations).where(and(eq(destinations.kind, 'google'), eq(destinations.enabled, true)));
  const teams = [...new Set(rows
    .filter((row) => isOAuthGoogle(row.kind, row.config) && googleServicesOf(row.config).includes('drive') && row.config.reconnect !== 'true')
    .map((row) => row.teamId))];
  const results: { teamId: number; ok: boolean }[] = [];
  for (const teamId of teams) {
    const last = lastBackgroundRun.get(teamId);
    if (last && now - last.at < (last.failed ? AFTER_ERROR_MS : BACKGROUND_EVERY_MS)) continue;
    let ok = true;
    try {
      const summary = await syncDriveIndex(teamId);
      if (summary.mode === 'full') console.info(`Index Drive (espace ${teamId}) : lecture complète, ${summary.count} éléments.`);
    } catch (caught) {
      ok = false;
      console.warn(`Index Drive (espace ${teamId}) : ${caught instanceof Error ? caught.message : String(caught)}`);
    }
    lastBackgroundRun.set(teamId, { at: now, failed: !ok });
    results.push({ teamId, ok });
  }
  return results;
}

function toDto(row: typeof driveItems.$inferSelect): DriveIndexItem {
  return {
    id: row.id,
    googleId: row.googleId,
    parentGoogleId: row.parentGoogleId,
    name: row.name,
    kind: row.kind,
    mimeType: row.mimeType,
    webViewLink: row.webViewLink,
    modifiedAt: row.modifiedAt ? row.modifiedAt.toISOString() : null,
    size: row.size ?? null,
    ownerName: row.ownerName,
    ownedByMe: row.ownedByMe,
    modifiedBy: row.modifiedBy,
    hasThumbnail: row.hasThumbnail,
  };
}

/** Résultat de `db.execute` : un tableau (postgres.js) ou `{ rows }` (PGlite). */
function rowsOf<T>(result: unknown): T[] {
  return Array.isArray(result) ? (result as T[]) : ((result as { rows?: T[] }).rows ?? []);
}

/** Poids total et nombre de fichiers de chaque dossier, sous-dossiers compris (sans boucle possible). */
async function folderTotals(teamId: number, folderIds: string[]): Promise<Map<string, { bytes: number; files: number }>> {
  const totals = new Map<string, { bytes: number; files: number }>();
  if (folderIds.length === 0) return totals;
  const result = await db.execute(sql`
    with recursive tree(root, google_id) as (
      select google_id, google_id from drive_items
      where team_id = ${teamId} and trashed = false and google_id in (${sql.join(folderIds.map((id) => sql`${id}`), sql`, `)})
      union
      select tree.root, child.google_id from drive_items child
      join tree on child.parent_google_id = tree.google_id
      where child.team_id = ${teamId} and child.trashed = false
    )
    select tree.root as root,
      coalesce(sum(item.size), 0)::float8 as bytes,
      (count(*) filter (where item.kind <> 'folder'))::int as files
    from tree
    join drive_items item on item.team_id = ${teamId} and item.google_id = tree.google_id
    where tree.google_id <> tree.root
    group by tree.root`);
  for (const row of rowsOf<{ root: string; bytes: number | string; files: number | string }>(result)) {
    totals.set(row.root, { bytes: Number(row.bytes), files: Number(row.files) });
  }
  return totals;
}

export async function listIndexFolder(
  teamId: number,
  parentGoogleId: string | null,
): Promise<DriveIndexItem[]> {
  const inParent = parentGoogleId
    ? eq(driveItems.parentGoogleId, parentGoogleId)
    : or(
        isNull(driveItems.parentGoogleId),
        sql`not exists (select 1 from drive_items p where p.team_id = ${teamId} and p.google_id = drive_items.parent_google_id and p.trashed = false)`,
      );
  const rows = await db
    .select()
    .from(driveItems)
    .where(and(eq(driveItems.teamId, teamId), eq(driveItems.trashed, false), inParent))
    .orderBy(sql`(${driveItems.kind} = 'folder') desc`, asc(driveItems.name))
    .limit(FOLDER_LIMIT);
  const items = rows.map(toDto);
  const totals = await folderTotals(teamId, items.filter((item) => item.kind === 'folder').map((item) => item.googleId));
  for (const item of items) {
    const total = totals.get(item.googleId);
    if (item.kind === 'folder') {
      item.size = total && total.bytes > 0 ? total.bytes : null;
      item.childCount = total?.files ?? 0;
    }
  }
  return items;
}

/** Galaxie : les dossiers, puis les fichiers les plus récents ; `total` dit combien le Drive en compte en tout. */
export async function listGalaxyItems(teamId: number): Promise<DriveGalaxyData> {
  const live = and(eq(driveItems.teamId, teamId), eq(driveItems.trashed, false));
  const [folders, files, [counted]] = await Promise.all([
    db.select().from(driveItems).where(and(live, eq(driveItems.kind, 'folder'))).orderBy(asc(driveItems.name)).limit(GALAXY_LIMIT),
    db.select().from(driveItems).where(and(live, ne(driveItems.kind, 'folder')))
      .orderBy(sql`${driveItems.modifiedAt} desc nulls last`, asc(driveItems.name)).limit(GALAXY_LIMIT),
    db.select({ n: count() }).from(driveItems).where(live),
  ]);
  return { items: [...folders, ...files].map(toDto), total: Number(counted?.n ?? 0) };
}

export async function searchIndex(teamId: number, query: string): Promise<DriveIndexItem[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const pattern = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
  const rows = await db
    .select()
    .from(driveItems)
    .where(
      and(
        eq(driveItems.teamId, teamId),
        eq(driveItems.trashed, false),
        or(ilike(driveItems.name, pattern), ilike(driveItems.contentText, pattern)),
      ),
    )
    .orderBy(asc(driveItems.name))
    .limit(100);
  return rows.map(toDto);
}

/** Chemin d'un dossier depuis « Mon Drive » (fil d'Ariane), sans boucle possible. */
export async function folderPath(teamId: number, googleId: string): Promise<{ id: string; name: string }[]> {
  const path: { id: string; name: string }[] = [];
  const seen = new Set<string>();
  let current: string | null = googleId;
  while (current && !seen.has(current) && path.length < 25) {
    seen.add(current);
    const [row] = await db.select({ googleId: driveItems.googleId, name: driveItems.name, parentGoogleId: driveItems.parentGoogleId })
      .from(driveItems)
      .where(and(eq(driveItems.teamId, teamId), eq(driveItems.googleId, current), eq(driveItems.trashed, false), eq(driveItems.kind, 'folder')))
      .limit(1);
    if (!row) break;
    path.unshift({ id: row.googleId, name: row.name });
    current = row.parentGoogleId;
  }
  return path;
}

/** Un élément de l'index de ce compte (jamais celui d'un autre espace). */
export async function getIndexedItem(teamId: number, googleId: string): Promise<DriveIndexItem | null> {
  const [row] = await db.select().from(driveItems)
    .where(and(eq(driveItems.teamId, teamId), eq(driveItems.googleId, googleId), eq(driveItems.trashed, false))).limit(1);
  return row ? toDto(row) : null;
}

export async function getIndexStatus(teamId: number): Promise<DriveIndexStatus> {
  const [state] = await db.select().from(driveSyncState).where(eq(driveSyncState.teamId, teamId)).limit(1);
  const [counted] = await db
    .select({ n: count() })
    .from(driveItems)
    .where(and(eq(driveItems.teamId, teamId), eq(driveItems.trashed, false)));
  return {
    lastSyncAt: state?.lastSyncAt ? state.lastSyncAt.toISOString() : null,
    lastError: state?.lastError ?? null,
    count: Number(counted?.n ?? 0),
    needsFullSync: !state?.lastSyncAt || (state.format ?? 0) < INDEX_FORMAT,
  };
}

export async function indexCreatedFile(teamId: number, file: GoogleFile, parentGoogleId?: string | null) {
  const f: GoogleFile = {
    ...file,
    parents: file.parents ?? (parentGoogleId ? [parentGoogleId] : []),
  };
  await upsertFiles(teamId, [f], new Date());
}

/** Fichiers d'essai des tests de bout en bout (E2E_FIXTURES=1) : indexés comme une vraie lecture complète du Drive. */
export async function indexFixtureFiles(teamId: number, files: GoogleFile[]): Promise<DriveSyncSummary> {
  await upsertFiles(teamId, files, new Date());
  await saveState(teamId, { pageToken: null, lastSyncAt: new Date(), lastError: null, format: INDEX_FORMAT });
  return { mode: 'full', count: files.length };
}

export async function removeIndexedFile(teamId: number, googleId: string) {
  await db
    .delete(driveItems)
    .where(and(eq(driveItems.teamId, teamId), eq(driveItems.googleId, googleId)));
}

export async function renameIndexedFile(teamId: number, googleId: string, name: string) {
  await db
    .update(driveItems)
    .set({ name, syncedAt: new Date() })
    .where(and(eq(driveItems.teamId, teamId), eq(driveItems.googleId, googleId)));
}

export type { GoogleFile as DriveIndexGoogleFile };
