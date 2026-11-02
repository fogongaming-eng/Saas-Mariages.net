'use server';

import { requireTeam } from '@/lib/team';
import { GoogleConnectionError } from '@/lib/google/connection';
import {
  folderPath,
  getIndexStatus,
  indexFixtureFiles,
  listGalaxyItems,
  listIndexFolder,
  refreshDriveIndexIfStale,
  searchIndex,
  syncDriveIndex,
} from '@/lib/drive/index-service';

function messageOf(caught: unknown): string {
  if (caught instanceof GoogleConnectionError) {
    return 'Connectez votre Google Drive pour synchroniser vos dossiers.';
  }
  return caught instanceof Error ? caught.message : 'Erreur inattendue.';
}

/** Tests de bout en bout : un Drive d'essai remplace Google (E2E_FIXTURES=1 seulement). */
const fixtures = () => process.env.E2E_FIXTURES === '1';

export async function syncDriveIndexAction(full = false) {
  const { team } = await requireTeam();
  try {
    if (fixtures()) {
      const { E2E_DRIVE_FILES } = await import('@/lib/drive/e2e-fixture');
      return { ok: true as const, ...(await indexFixtureFiles(team.id, E2E_DRIVE_FILES)) };
    }
    const summary = await syncDriveIndex(team.id, { full });
    return { ok: true as const, ...summary };
  } catch (caught) {
    return { ok: false as const, error: messageOf(caught), google: caught instanceof GoogleConnectionError };
  }
}

/** À l'ouverture de Fichiers : relit les changements du Drive si l'index a plus d'une minute. */
export async function refreshDriveIndexAction() {
  const { team } = await requireTeam();
  if (fixtures()) return { ok: true as const, changed: 0 };
  try {
    const summary = await refreshDriveIndexIfStale(team.id, 60_000);
    return { ok: true as const, changed: summary?.count ?? 0 };
  } catch (caught) {
    return { ok: false as const, error: messageOf(caught), google: caught instanceof GoogleConnectionError };
  }
}

export async function listDriveIndexAction(parentGoogleId: string | null = null) {
  const { team } = await requireTeam();
  try {
    return { ok: true as const, items: await listIndexFolder(team.id, parentGoogleId) };
  } catch (caught) {
    return { ok: false as const, error: messageOf(caught), google: caught instanceof GoogleConnectionError };
  }
}

export async function galaxyDriveIndexAction() {
  const { team } = await requireTeam();
  try {
    return { ok: true as const, ...(await listGalaxyItems(team.id)) };
  } catch (caught) {
    return { ok: false as const, error: messageOf(caught), google: caught instanceof GoogleConnectionError };
  }
}

export async function folderPathAction(googleId: string) {
  const { team } = await requireTeam();
  try {
    return { ok: true as const, path: await folderPath(team.id, googleId) };
  } catch (caught) {
    return { ok: false as const, error: messageOf(caught), google: caught instanceof GoogleConnectionError };
  }
}

export async function searchDriveIndexAction(query: string) {
  const { team } = await requireTeam();
  try {
    return { ok: true as const, items: await searchIndex(team.id, query) };
  } catch (caught) {
    return { ok: false as const, error: messageOf(caught), google: caught instanceof GoogleConnectionError };
  }
}

export async function driveIndexStatusAction() {
  const { team } = await requireTeam();
  try {
    return { ok: true as const, status: await getIndexStatus(team.id) };
  } catch (caught) {
    return { ok: false as const, error: messageOf(caught), google: caught instanceof GoogleConnectionError };
  }
}
