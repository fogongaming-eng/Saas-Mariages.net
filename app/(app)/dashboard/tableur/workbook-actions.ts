'use server';

import { requireTeam } from '@/lib/team';
import { GoogleConnectionError } from '@/lib/google/connection';
import { GoogleSheetsError } from '@/lib/google/spreadsheets';
import { WorkbookConflictError, saveWorkbook } from '@/lib/google/workbook-api';
import { WorkbookPayloadSchema, workbookRequests, type SavedSheet } from '@/lib/google/workbook';
import { E2E_WORKBOOK_ID } from '@/lib/google/workbook-fixture';

export type SaveWorkbookResult = { ok: true; revision: string | null; savedAt: string; sheets: SavedSheet[] } | { ok: false; error: string; conflict?: boolean };

/** Enregistre dans Google Sheets le classeur modifié dans Aumatly (appelé automatiquement après chaque modification). */
export async function saveWorkbookAction(raw: unknown): Promise<SaveWorkbookResult> {
  const { team } = await requireTeam();
  const parsed = WorkbookPayloadSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Le contenu du tableur est invalide.' };
  // Tableur d'essai des tests de bout en bout : l'enregistrement est préparé exactement comme pour Google, sans l'envoyer.
  if (process.env.E2E_FIXTURES === '1' && parsed.data.spreadsheetId === E2E_WORKBOOK_ID) {
    let next = 1_000;
    const { sheets } = workbookRequests(parsed.data, [{ sheetId: 0, rowCount: 1000, columnCount: 26 }, { sheetId: 7, rowCount: 200, columnCount: 10 }], () => next++);
    return { ok: true, revision: parsed.data.revision, savedAt: new Date().toISOString(), sheets };
  }
  try {
    const { revision, sheets } = await saveWorkbook(team.id, parsed.data);
    return { ok: true, revision, savedAt: new Date().toISOString(), sheets };
  } catch (error) {
    if (error instanceof WorkbookConflictError) return { ok: false, error: error.message, conflict: true };
    if (error instanceof GoogleConnectionError || error instanceof GoogleSheetsError) return { ok: false, error: error.message };
    console.error('Tableur Google', 'enregistrement impossible');
    return { ok: false, error: 'L’enregistrement dans Google Sheets n’a pas abouti. Vos modifications restent affichées : réessayez.' };
  }
}
