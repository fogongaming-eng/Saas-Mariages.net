'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requireTeam } from '@/lib/team';
import { GoogleConnectionError } from '@/lib/google/connection';
import { GoogleSheetsError } from '@/lib/google/spreadsheets';
import { createSpreadsheet } from '@/lib/google/spreadsheet-list';

export type CreateSpreadsheetState = { error?: string };

const NameSchema = z.string().trim().min(1, { error: 'Donnez un nom au tableur.' }).max(200, { error: 'Nom trop long (200 caractères au plus).' });

/** Crée un tableur Google vide et l'ouvre aussitôt dans Aumatly. */
export async function createSpreadsheetAction(_: CreateSpreadsheetState, formData: FormData): Promise<CreateSpreadsheetState> {
  const { team } = await requireTeam();
  const parsed = NameSchema.safeParse(formData.get('name') ?? '');
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Nom invalide.' };
  let id: string;
  try {
    id = await createSpreadsheet(team.id, parsed.data);
  } catch (error) {
    if (error instanceof GoogleConnectionError || error instanceof GoogleSheetsError) return { error: error.message };
    console.error('Tableur Google', 'création impossible');
    return { error: 'Google n’a pas créé le tableur. Réessayez dans un instant.' };
  }
  redirect(`/dashboard/tableur?id=${encodeURIComponent(id)}`);
}
