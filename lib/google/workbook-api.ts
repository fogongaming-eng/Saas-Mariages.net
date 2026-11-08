import 'server-only';

import { googleAccessForTeam } from './connection';
import { GoogleSheetsError, sheetsRequest } from './spreadsheets';
import {
  WORKBOOK_LIMITS, changedSince, columnLetter, googleToUniver, workbookRequests,
  type GoogleSheetProperties, type GoogleSpreadsheet, type SavedSheet, type UniverWorkbook, type WorkbookPayload,
} from './workbook';

/** Le tableur a changé dans Google Sheets depuis son ouverture : on n'écrase jamais ces modifications. */
export class WorkbookConflictError extends Error {
  constructor() { super('Ce tableur a été modifié ailleurs depuis son ouverture. Rechargez la page pour reprendre la dernière version.'); }
}

// Seuls les champs utiles sont demandés à Google : valeurs, formules, mise en forme saisie, tailles et fusions.
const GRID_FIELDS = [
  'spreadsheetId', 'properties.title',
  'sheets(properties(sheetId,title,index,hidden,gridProperties,tabColorStyle),merges,data(startRow,startColumn,rowMetadata.pixelSize,columnMetadata.pixelSize,'
  + 'rowData.values(userEnteredValue,effectiveValue,userEnteredFormat(numberFormat,backgroundColorStyle,borders,horizontalAlignment,verticalAlignment,wrapStrategy,textRotation,textFormat))))',
].join(',');

const quoteSheet = (title: string) => `'${title.replace(/'/g, "''")}'`;

/** Date de dernière modification (Drive) : sert de repère pour ne jamais écraser une modification faite ailleurs. */
async function revisionOf(accessToken: string, spreadsheetId: string): Promise<string | null> {
  try {
    const response = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(spreadsheetId)}?fields=modifiedTime&supportsAllDrives=true`, {
      headers: { authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return null;
    const body = await response.json() as { modifiedTime?: unknown };
    return typeof body.modifiedTime === 'string' ? body.modifiedTime : null;
  } catch {
    return null;
  }
}

/**
 * Repère de version : l'heure de Google au moment où Aumatly a lu ou écrit le tableur. Drive peut mettre quelques
 * secondes à dater une modification ; comparer des heures (et non deux dates identiques) évite qu'un enregistrement
 * d'Aumatly passe ensuite pour une modification faite ailleurs.
 */
async function googleSheetsCall<T>(accessToken: string, path: string, init?: RequestInit): Promise<{ body: T; at: string | null }> {
  const response = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${path}`, {
    ...init,
    headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json', ...(init?.headers ?? {}) },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new GoogleSheetsError(`Google Sheets a répondu ${response.status}.`, response.status);
  const date = Date.parse(response.headers.get('date') ?? '');
  return { body: await response.json() as T, at: Number.isFinite(date) ? new Date(date).toISOString() : null };
}

/** Dernière modification du tableur dans Google (pour rafraîchir un tableur ouvert quand il change ailleurs). */
export async function workbookModifiedTime(teamId: number, spreadsheetId: string): Promise<string | null> {
  const { accessToken } = await googleAccessForTeam(teamId, 'sheets');
  return revisionOf(accessToken, spreadsheetId);
}

export type LoadedWorkbook = { workbook: UniverWorkbook; revision: string | null; title: string; url: string; truncated: boolean };

/** Ouvre un tableur Google du compte relié : tous les onglets, dans la zone ouverte dans Aumatly. */
export async function loadWorkbook(teamId: number, spreadsheetId: string): Promise<LoadedWorkbook> {
  const { accessToken } = await googleAccessForTeam(teamId, 'sheets');
  const id = encodeURIComponent(spreadsheetId);
  const meta = await sheetsRequest<{ sheets?: { properties?: GoogleSheetProperties }[] }>(accessToken, `${id}?fields=sheets.properties`);
  const ranges = (meta.sheets ?? []).slice(0, WORKBOOK_LIMITS.sheets).flatMap(({ properties }) => {
    if (!properties) return [];
    const rows = Math.min(properties.gridProperties?.rowCount ?? WORKBOOK_LIMITS.rows, WORKBOOK_LIMITS.rows);
    const columns = Math.min(properties.gridProperties?.columnCount ?? 26, WORKBOOK_LIMITS.columns);
    return [`${quoteSheet(properties.title)}!A1:${columnLetter(Math.max(1, columns) - 1)}${Math.max(1, rows)}`];
  });
  const query = [...ranges.map((range) => `ranges=${encodeURIComponent(range)}`), 'includeGridData=true', `fields=${encodeURIComponent(GRID_FIELDS)}`].join('&');
  const [grid, modifiedTime] = await Promise.all([
    googleSheetsCall<GoogleSpreadsheet>(accessToken, `${id}?${query}`),
    revisionOf(accessToken, spreadsheetId),
  ]);
  const spreadsheet = grid.body;
  const workbook = googleToUniver({ ...spreadsheet, spreadsheetId });
  return {
    workbook,
    revision: grid.at ?? modifiedTime,
    title: spreadsheet.properties?.title ?? 'Tableur Google',
    url: `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/edit`,
    truncated: Boolean(workbook.custom?.truncated),
  };
}

/**
 * Enregistre le classeur affiché dans le tableur Google, en une seule mise à jour (tout ou rien). Les onglets protégés
 * (remplis par Aumatly) ne sont ni écrits ni supprimés.
 */
export async function saveWorkbook(teamId: number, payload: WorkbookPayload, options: { protectedSheetIds?: number[] } = {}): Promise<{ revision: string | null; sheets: SavedSheet[] }> {
  const { accessToken } = await googleAccessForTeam(teamId, 'sheets');
  const id = encodeURIComponent(payload.spreadsheetId);
  if (payload.revision) {
    const current = await revisionOf(accessToken, payload.spreadsheetId);
    if (changedSince(current, payload.revision)) throw new WorkbookConflictError();
  }
  const meta = await sheetsRequest<{ sheets?: { properties?: GoogleSheetProperties }[] }>(accessToken, `${id}?fields=sheets.properties(sheetId,gridProperties)`);
  const existing = (meta.sheets ?? []).flatMap(({ properties }) => properties ? [{
    sheetId: properties.sheetId,
    rowCount: properties.gridProperties?.rowCount ?? 0,
    columnCount: properties.gridProperties?.columnCount ?? 0,
  }] : []);
  const used = new Set(existing.map((sheet) => sheet.sheetId));
  const newSheetId = () => {
    let candidate = 0;
    do candidate = 100_000 + Math.floor(Math.random() * 1_900_000_000); while (used.has(candidate));
    used.add(candidate);
    return candidate;
  };
  const { requests, sheets } = workbookRequests(payload, existing, newSheetId, options);
  let written: string | null = null;
  try {
    if (requests.length) written = (await googleSheetsCall(accessToken, `${id}:batchUpdate`, { method: 'POST', body: JSON.stringify({ requests }) })).at;
  } catch (error) {
    if (error instanceof GoogleSheetsError) throw new GoogleSheetsError('Google Sheets a refusé l’enregistrement. Vos modifications restent affichées : réessayez.');
    throw new GoogleSheetsError('Google Sheets est injoignable : vos modifications restent affichées, réessayez.');
  }
  return { revision: written ?? await revisionOf(accessToken, payload.spreadsheetId), sheets };
}
