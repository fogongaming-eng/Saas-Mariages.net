'use server';

import { requireTeam } from '@/lib/team';
import { GoogleConnectionError } from '@/lib/google/connection';
import {
  getIndexStatus,
  listIndexFolder,
  searchIndex,
  syncDriveIndex,
} from '@/lib/drive/index-service';

function messageOf(caught: unknown): string {
  if (caught instanceof GoogleConnectionError) {
    return 'Connectez votre Google Drive pour synchroniser vos dossiers.';
  }
  return caught instanceof Error ? caught.message : 'Erreur inattendue.';
}

export async function syncDriveIndexAction(full = false) {
  const { team } = await requireTeam();
  try {
    const summary = await syncDriveIndex(team.id, { full });
    return { ok: true as const, ...summary };
  } catch (caught) {
    return { ok: false as const, error: messageOf(caught) };
  }
}

export async function listDriveIndexAction(parentGoogleId: string | null = null) {
  const { team } = await requireTeam();
  try {
    return { ok: true as const, items: await listIndexFolder(team.id, parentGoogleId) };
  } catch (caught) {
    return { ok: false as const, error: messageOf(caught) };
  }
}

export async function searchDriveIndexAction(query: string) {
  const { team } = await requireTeam();
  try {
    return { ok: true as const, items: await searchIndex(team.id, query) };
  } catch (caught) {
    return { ok: false as const, error: messageOf(caught) };
  }
}

export async function driveIndexStatusAction() {
  const { team } = await requireTeam();
  try {
    return { ok: true as const, status: await getIndexStatus(team.id) };
  } catch (caught) {
    return { ok: false as const, error: messageOf(caught) };
  }
}