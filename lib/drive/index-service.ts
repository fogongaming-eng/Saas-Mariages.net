import 'server-only';

import { and, asc, eq, ilike, inArray, isNull, lt, or, sql } from 'drizzle-orm';

import { db } from '@/lib/db/drizzle';
import { driveItems, driveSyncState, type NewDriveItem } from '@/lib/db/schema';
import { googleAccessForTeam } from '@/lib/google/connection';
import { driveRequest, GoogleDriveApiError } from '@/lib/google/drive-api';
import type { DriveIndexItem, DriveIndexStatus, DriveSyncSummary } from '@/lib/drive/types';

const FOLDER_MIME = 'application/vnd.google-apps.folder';
const FILE_FIELDS = 'id,name,mimeType,webViewLink,parents,modifiedTime,trashed';
const MAX_FILES = 10000;
const BATCH = 200;

type GoogleFile = {
  id: string;
  name: string;
  mimeType?: string;
  webViewLink?: string;
  parents?: string[];
  modifiedTime?: string;
  trashed?: boolean;
};

type ChangesResponse = {
  nextPageToken?: string;
  newStartPageToken?: string;
  changes?: { fileId: string; removed?: boolean; file?: GoogleFile }[];
};

function kindOf(mime?: string): string {
  if (!mime) return 'other';
  if (mime === FOLDER_MIME) return 'folder';
  if (mime === 'application/vnd.google-apps.document' || mime.includes('word')) return 'doc';
  if (mime.includes('spreadsheet') || mime.includes('excel')) return 'sheet';
  if (mime.includes('pdf')) return 'pdf';
  if (mime.startsWith('image/')) return 'image';
  return 'other';
}

function toRow(teamId: number, f: GoogleFile, syncedAt: Date): NewDriveItem {
  return {
    teamId,
    googleId: f.id,
    parentGoogleId: f.parents?.[0] ?? null,
    name: f.name,
    kind: kindOf(f.mimeType),
    mimeType: f.mimeType ?? null,
    webViewLink: f.webViewLink ?? null,
    trashed: Boolean(f.trashed),
    modifiedAt: f.modifiedTime ? new Date(f.modifiedTime) : null,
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
          syncedAt: sql`excluded.synced_at`,
        },
      });
  }
}

async function saveState(
  teamId: number,
  patch: { pageToken?: string | null; lastSyncAt?: Date | null; lastError?: string | null },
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

  // Listing complet : ce qui n'a pas ete revu n'existe plus (ou a ete mis a la corbeille).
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
  const state = await db.select().from(driveSyncState).where(eq(driveSyncState.teamId, teamId)).limit(1);
  const savedToken = state[0]?.pageToken ?? null;

  try {
    if (savedToken && !options.full) {
      try {
        return await incrementalSync(teamId, access.accessToken, savedToken);
      } catch (caught) {
        // 410 : jeton expire -> on repart d'une synchro complete.
        if (!(caught instanceof GoogleDriveApiError && caught.status === 410)) throw caught;
      }
    }
    return await fullSync(teamId, access.accessToken);
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : 'Synchronisation impossible.';
    await saveState(teamId, { lastError: message });
    throw caught;
  }
}

function toDto(row: typeof driveItems.$inferSelect): DriveIndexItem {
  return {
    id: row.id,
    googleId: row.googleId,
    name: row.name,
    kind: row.kind,
    mimeType: row.mimeType,
    webViewLink: row.webViewLink,
    modifiedAt: row.modifiedAt ? row.modifiedAt.toISOString() : null,
  };
}

export async function listIndexFolder(
  teamId: number,
  parentGoogleId: string | null,
): Promise<DriveIndexItem[]> {
  const inParent = parentGoogleId
    ? eq(driveItems.parentGoogleId, parentGoogleId)
    : or(
        isNull(driveItems.parentGoogleId),
        sql`not exists (select 1 from drive_items p where p.team_id = ${teamId} and p.google_id = drive_items.parent_google_id)`,
      );
  const rows = await db
    .select()
    .from(driveItems)
    .where(and(eq(driveItems.teamId, teamId), eq(driveItems.trashed, false), inParent))
    .orderBy(sql`(${driveItems.kind} = 'folder') desc`, asc(driveItems.name))
    .limit(500);
  return rows.map(toDto);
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

export async function getIndexStatus(teamId: number): Promise<DriveIndexStatus> {
  const state = await db.select().from(driveSyncState).where(eq(driveSyncState.teamId, teamId)).limit(1);
  const counted = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(driveItems)
    .where(and(eq(driveItems.teamId, teamId), eq(driveItems.trashed, false)));
  return {
    lastSyncAt: state[0]?.lastSyncAt ? state[0].lastSyncAt.toISOString() : null,
    lastError: state[0]?.lastError ?? null,
    count: Number(counted[0]?.n ?? 0),
  };
}
export async function indexCreatedFile(teamId: number, file: GoogleFile, parentGoogleId?: string | null) {
  const f: GoogleFile = {
    ...file,
    parents: file.parents ?? (parentGoogleId ? [parentGoogleId] : []),
  };
  await upsertFiles(teamId, [f], new Date());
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
