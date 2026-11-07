'use server';

import { after } from 'next/server';
import { requireTeam } from '@/lib/team';
import { GoogleConnectionError } from '@/lib/google/connection';
import { managedSheetIds, markSheetEditing } from '@/lib/google/data-sync';
import { pullPrices } from '@/lib/google/price-sync';
import { GoogleSheetsError } from '@/lib/google/spreadsheets';
import { WorkbookConflictError, saveWorkbook, workbookModifiedTime } from '@/lib/google/workbook-api';
import { WorkbookPayloadSchema, workbookRequests, type SavedSheet } from '@/lib/google/workbook';
import { managedTableSheetIds } from '@/lib/sheets/tables';
import { E2E_EXISTING_SHEETS, E2E_MANAGED_SHEET_IDS, E2E_WORKBOOK_ID } from '@/lib/google/workbook-fixture';

export type SaveWorkbookResult = { ok: true; revision: string | null; savedAt: string; sheets: SavedSheet[] } | { ok: false; error: string; conflict?: boolean };

const SPREADSHEET_ID = /^[A-Za-z0-9_-]{10,200}$/;

/** Enregistre dans Google Sheets le classeur modifié dans Aumatly (appelé automatiquement après chaque modification). */
export async function saveWorkbookAction(raw: unknown): Promise<SaveWorkbookResult> {
  const { team } = await requireTeam();
  const parsed = WorkbookPayloadSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Le contenu du tableur est invalide.' };
  // Tableur d'essai des tests de bout en bout : l'enregistrement est préparé exactement comme pour Google, sans l'envoyer.
  if (process.env.E2E_FIXTURES === '1' && parsed.data.spreadsheetId === E2E_WORKBOOK_ID) {
    let next = 1_000;
    const { sheets } = workbookRequests(parsed.data, E2E_EXISTING_SHEETS, () => next++, { protectedSheetIds: E2E_MANAGED_SHEET_IDS });
    return { ok: true, revision: parsed.data.revision, savedAt: new Date().toISOString(), sheets };
  }
  try {
    // Onglets tenus par Aumatly (tableur Aumatly, tableaux tenus à jour) : jamais écrits d'ici. Dans le tableur Aumatly,
    // leur mise à jour patiente pendant l'édition.
    const [dataTabs, tables] = await Promise.all([managedSheetIds(team.id, parsed.data.spreadsheetId), managedTableSheetIds(team.id, parsed.data.spreadsheetId)]);
    const managed = [...new Set([...dataTabs, ...tables])];
    const aumatly = await markSheetEditing(team.id, parsed.data.spreadsheetId);
    const { revision, sheets } = await saveWorkbook(team.id, parsed.data, { protectedSheetIds: managed });
    // L'onglet Tarifs a peut-être changé : le catalogue des devis est relu juste après.
    if (aumatly) after(() => pullPrices(team.id));
    return { ok: true, revision, savedAt: new Date().toISOString(), sheets };
  } catch (error) {
    if (error instanceof WorkbookConflictError) return { ok: false, error: error.message, conflict: true };
    if (error instanceof GoogleConnectionError || error instanceof GoogleSheetsError) return { ok: false, error: error.message };
    console.error('Tableur Google', 'enregistrement impossible');
    return { ok: false, error: 'L’enregistrement dans Google Sheets n’a pas abouti. Vos modifications restent affichées : réessayez.' };
  }
}

/** Dernière modification du tableur dans Google : le tableur ouvert se met à jour s'il a changé ailleurs. */
export async function workbookModifiedAction(spreadsheetId: string): Promise<string | null> {
  const { team } = await requireTeam();
  if (!SPREADSHEET_ID.test(spreadsheetId)) return null;
  if (process.env.E2E_FIXTURES === '1' && spreadsheetId === E2E_WORKBOOK_ID) return null;
  return workbookModifiedTime(team.id, spreadsheetId).catch(() => null);
}
