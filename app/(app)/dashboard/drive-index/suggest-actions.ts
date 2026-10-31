'use server';

import { requireTeam } from '@/lib/team';
import { GoogleConnectionError } from '@/lib/google/connection';
import {
  acceptSuggestion,
  listPendingSuggestions,
  rejectSuggestion,
  suggestForFolder,
} from '@/lib/drive/suggest-service';

function messageOf(caught: unknown): string {
  if (caught instanceof GoogleConnectionError) {
    return 'Connectez votre Google Drive pour utiliser le tri.';
  }
  return caught instanceof Error ? caught.message : 'Erreur inattendue.';
}

export async function suggestDriveFolderAction(parentGoogleId: string | null = null) {
  const { team } = await requireTeam();
  try {
    return { ok: true as const, ...(await suggestForFolder(team.id, parentGoogleId)) };
  } catch (caught) {
    return { ok: false as const, error: messageOf(caught) };
  }
}

export async function listDriveSuggestionsAction() {
  const { team } = await requireTeam();
  try {
    return { ok: true as const, items: await listPendingSuggestions(team.id) };
  } catch (caught) {
    return { ok: false as const, error: messageOf(caught) };
  }
}

export async function acceptDriveSuggestionAction(id: number) {
  const { team } = await requireTeam();
  try {
    await acceptSuggestion(team.id, id);
    return { ok: true as const };
  } catch (caught) {
    return { ok: false as const, error: messageOf(caught) };
  }
}

export async function rejectDriveSuggestionAction(id: number) {
  const { team } = await requireTeam();
  try {
    await rejectSuggestion(team.id, id);
    return { ok: true as const };
  } catch (caught) {
    return { ok: false as const, error: messageOf(caught) };
  }
}