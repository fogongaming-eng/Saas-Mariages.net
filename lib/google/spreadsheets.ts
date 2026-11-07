import 'server-only';

export const PRICE_SHEET = 'Tarifs';
export const QUOTE_SHEET = 'Devis';
export const PRICE_HEADERS = ['Prestation', 'Description', 'Prix HT (€)', 'Unité', 'TVA (%)'];
export const QUOTE_HEADERS = ['N° devis', 'Créé le', 'Client', 'Date du mariage', 'Total TTC (€)', 'Valable jusqu’au'];

export class GoogleSheetsError extends Error {
  constructor(message: string) { super(message); }
}

export async function sheetsRequest<T>(accessToken: string, path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${path}`, {
    ...init,
    headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json', ...(init?.headers ?? {}) },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new GoogleSheetsError(`Google Sheets a répondu ${response.status}.`);
  return await response.json() as T;
}

/** Onglets « Tarifs » et « Devis » créés s'ils manquent (avec leurs en-têtes) ; renvoie l'identifiant de chaque onglet. */
export async function ensureQuoteSheets(accessToken: string, spreadsheetId: string): Promise<Map<string, number>> {
  const id = encodeURIComponent(spreadsheetId);
  const meta = await sheetsRequest<{ sheets?: { properties?: { sheetId?: number; title?: string } }[] }>(
    accessToken, `${id}?fields=${encodeURIComponent('sheets.properties(sheetId,title)')}`,
  );
  const ids = new Map<string, number>();
  for (const sheet of meta.sheets ?? []) {
    if (sheet.properties?.title) ids.set(sheet.properties.title, sheet.properties.sheetId ?? -1);
  }
  const missing = [PRICE_SHEET, QUOTE_SHEET].filter((title) => !ids.has(title));
  if (missing.length) {
    const reply = await sheetsRequest<{ replies?: { addSheet?: { properties?: { sheetId?: number; title?: string } } }[] }>(accessToken, `${id}:batchUpdate`, {
      method: 'POST',
      body: JSON.stringify({ requests: missing.map((title) => ({ addSheet: { properties: { title } } })) }),
    });
    for (const added of reply?.replies ?? []) {
      if (added.addSheet?.properties?.title) ids.set(added.addSheet.properties.title, added.addSheet.properties.sheetId ?? -1);
    }
    for (const [title, headers] of [[PRICE_SHEET, PRICE_HEADERS], [QUOTE_SHEET, QUOTE_HEADERS]] as const) {
      if (!missing.includes(title)) continue;
      await sheetsRequest(accessToken, `${id}/values/${encodeURIComponent(`${title}!A1`)}?valueInputOption=RAW`, {
        method: 'PUT',
        body: JSON.stringify({ values: [headers] }),
      });
    }
  }
  return ids;
}

export type SheetPriceRow = {
  name: string;
  description: string;
  priceCents: number;
  unit: string;
  vatRate: number;
  row: number;
};

/** Une ligne de l'onglet Tarifs : son numéro, son nom, et la prestation lue (ou la raison pour laquelle elle ne l'est pas). */
export type PriceTableRow = { row: number; name: string; parsed: SheetPriceRow | null; problem: string | null };
export type PriceTable = { sheetId: number | null; lastRow: number; rows: PriceTableRow[] };

type Cell = string | number | boolean | null | undefined;
const cellText = (value: Cell) => (value === null || value === undefined ? '' : String(value)).trim();

/** Montant saisi (« 1 500 », « 1500,50 € », ou nombre) en centimes ; `null` s'il est illisible ou négatif. */
function parseSheetMoney(value: Cell): number | null {
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 && Number.isSafeInteger(Math.round(value * 100)) ? Math.round(value * 100) : null;
  const normalized = cellText(value).replace(/\s/g, '').replace(/[€]/g, '').replace(',', '.');
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) return null;
  const amount = Number(normalized);
  return Number.isSafeInteger(Math.round(amount * 100)) ? Math.round(amount * 100) : null;
}

/** TVA saisie (« 20 », « 20 % », ou 0,2 dans une cellule au format pourcentage) en pourcentage entier. */
function parseVat(value: Cell): number | null {
  if (typeof value === 'number') {
    const percent = value > 0 && value < 1 ? Math.round(value * 1000) / 10 : value;
    return Number.isInteger(percent) && percent >= 0 && percent <= 100 ? percent : null;
  }
  const text = cellText(value).replace('%', '').replace(',', '.').trim();
  if (!/^\d+(?:\.\d+)?$/.test(text)) return null;
  const percent = Number(text);
  return Number.isInteger(percent) && percent <= 100 ? percent : null;
}

/** Onglet Tarifs relu tel qu'il est (valeurs brutes, sans la mise en forme du tableur) : rien n'est écrit. */
export async function readPriceTable(accessToken: string, spreadsheetId: string): Promise<PriceTable> {
  const ids = await ensureQuoteSheets(accessToken, spreadsheetId);
  const result = await sheetsRequest<{ values?: Cell[][] }>(
    accessToken, `${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`${PRICE_SHEET}!A1:E`)}?valueRenderOption=UNFORMATTED_VALUE`,
  );
  const sheetId = ids.get(PRICE_SHEET);
  const table: PriceTable = { sheetId: sheetId === undefined || sheetId < 0 ? null : sheetId, lastRow: 1, rows: [] };
  const values = result.values ?? [];
  if (!values.length) return table;
  const headers = values[0]!.map((value) => cellText(value).toLocaleLowerCase('fr-FR'));
  const columns = PRICE_HEADERS.map((header) => headers.indexOf(header.toLocaleLowerCase('fr-FR')));
  if (columns.some((column) => column < 0)) throw new GoogleSheetsError('L’onglet Tarifs doit garder ses cinq colonnes d’en-tête : Prestation, Description, Prix HT (€), Unité, TVA (%).');
  table.lastRow = values.length;
  const seen = new Set<string>();
  for (const [index, cells] of values.slice(1).entries()) {
    const row = index + 2;
    const value = (column: number) => cells[columns[column]!];
    const name = cellText(value(0));
    if (!name) continue;
    const key = name.toLocaleLowerCase('fr-FR');
    const priceCents = parseSheetMoney(value(2));
    const vatRate = parseVat(value(4));
    let problem: string | null = null;
    if (seen.has(key)) problem = `Ligne ${row} : « ${name} » figure déjà plus haut, seule la première ligne compte.`;
    else if (name.length > 160) problem = `Ligne ${row} : le nom de la prestation dépasse 160 caractères.`;
    else if (priceCents === null) problem = `Ligne ${row} : le prix HT de « ${name} » est illisible.`;
    else if (vatRate === null) problem = `Ligne ${row} : la TVA de « ${name} » doit être un pourcentage entier (20, 10, 0…).`;
    seen.add(key);
    table.rows.push({
      row, name, problem,
      parsed: problem ? null : {
        name, description: cellText(value(1)).slice(0, 500), priceCents: priceCents!, unit: cellText(value(3)).slice(0, 40) || 'forfait', vatRate: vatRate!, row,
      },
    });
  }
  return table;
}

/** Prestations lisibles de l'onglet Tarifs (les lignes illisibles sont ignorées). */
export async function readPriceSheet(accessToken: string, spreadsheetId: string): Promise<SheetPriceRow[]> {
  return (await readPriceTable(accessToken, spreadsheetId)).rows.flatMap((row) => row.parsed ? [row.parsed] : []);
}

type PriceValues = { name: string; description: string | null; priceCents: number; unit: string; vatRate: number };
const priceCells = (item: PriceValues) => [item.name, item.description ?? '', item.priceCents / 100, item.unit, item.vatRate];

/** Réécrit une seule ligne de l'onglet Tarifs (le reste du tableur, formules comprises, n'est pas touché). */
export async function writePriceRow(accessToken: string, spreadsheetId: string, row: number, item: PriceValues) {
  await sheetsRequest(accessToken, `${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`${PRICE_SHEET}!A${row}:E${row}`)}?valueInputOption=RAW`, {
    method: 'PUT',
    body: JSON.stringify({ values: [priceCells(item)] }),
  });
}

/** Ajoute des prestations sous les lignes existantes de l'onglet Tarifs. */
export async function appendPriceRows(accessToken: string, spreadsheetId: string, items: PriceValues[]) {
  if (!items.length) return;
  await sheetsRequest(accessToken, `${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`${PRICE_SHEET}!A:E`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
    method: 'POST',
    body: JSON.stringify({ values: items.map(priceCells) }),
  });
}

/** Retire une ligne de l'onglet Tarifs (les lignes du dessous remontent). */
export async function deletePriceRow(accessToken: string, spreadsheetId: string, sheetId: number, row: number) {
  await sheetsRequest(accessToken, `${encodeURIComponent(spreadsheetId)}:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({ requests: [{ deleteDimension: { range: { sheetId, dimension: 'ROWS', startIndex: row - 1, endIndex: row } } }] }),
  });
}

export async function appendQuoteToSheet(
  accessToken: string,
  spreadsheetId: string,
  values: (string | number)[],
) {
  await ensureQuoteSheets(accessToken, spreadsheetId);
  // En-tête d'avant le 7 nov. 2026 (« Couple ») : remplacé par « Client », seulement s'il n'a pas été modifié depuis.
  const header = `${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`${QUOTE_SHEET}!C1`)}`;
  const current = await sheetsRequest<{ values?: unknown[][] }>(accessToken, header).catch(() => null);
  if (current?.values?.[0]?.[0] === 'Couple') {
    await sheetsRequest(accessToken, `${header}?valueInputOption=RAW`, { method: 'PUT', body: JSON.stringify({ values: [['Client']] }) }).catch(() => null);
  }
  await sheetsRequest(accessToken, `${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`${QUOTE_SHEET}!A:F`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
    method: 'POST',
    body: JSON.stringify({ values: [values] }),
  });
}
