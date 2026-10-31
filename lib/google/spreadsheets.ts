import 'server-only';

export const PRICE_SHEET = 'Tarifs';
export const QUOTE_SHEET = 'Devis';
export const PRICE_HEADERS = ['Prestation', 'Description', 'Prix HT (€)', 'Unité', 'TVA (%)'];
export const QUOTE_HEADERS = ['N° devis', 'Créé le', 'Couple', 'Date du mariage', 'Total TTC (€)', 'Valable jusqu’au'];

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

export async function ensureQuoteSheets(accessToken: string, spreadsheetId: string) {
  const id = encodeURIComponent(spreadsheetId);
  const meta = await sheetsRequest<{ sheets?: { properties?: { title?: string } }[] }>(
    accessToken, `${id}?fields=sheets.properties.title`,
  );
  const existing = new Set((meta.sheets ?? []).map((sheet) => sheet.properties?.title).filter(Boolean));
  const missing = [PRICE_SHEET, QUOTE_SHEET].filter((title) => !existing.has(title));
  if (missing.length) {
    await sheetsRequest(accessToken, `${id}:batchUpdate`, {
      method: 'POST',
      body: JSON.stringify({ requests: missing.map((title) => ({ addSheet: { properties: { title } } })) }),
    });
  }
  for (const [title, headers] of [[PRICE_SHEET, PRICE_HEADERS], [QUOTE_SHEET, QUOTE_HEADERS]] as const) {
    if (existing.has(title)) continue;
    await sheetsRequest(accessToken, `${id}/values/${encodeURIComponent(`${title}!A1`)}?valueInputOption=RAW`, {
      method: 'PUT',
      body: JSON.stringify({ values: [headers] }),
    });
  }
}

export type SheetPriceRow = {
  name: string;
  description: string;
  priceCents: number;
  unit: string;
  vatRate: number;
  row: number;
};

function parseSheetMoney(value: string): number | null {
  const normalized = value.trim().replace(/\s/g, '').replace(/[€]/g, '').replace(',', '.');
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) return null;
  const amount = Number(normalized);
  return Number.isSafeInteger(Math.round(amount * 100)) ? Math.round(amount * 100) : null;
}

export async function readPriceSheet(accessToken: string, spreadsheetId: string): Promise<SheetPriceRow[]> {
  await ensureQuoteSheets(accessToken, spreadsheetId);
  const result = await sheetsRequest<{ values?: string[][] }>(
    accessToken, `${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`${PRICE_SHEET}!A1:E1001`)}`,
  );
  const rows = result.values ?? [];
  if (!rows.length) return [];
  const headers = rows[0]!.map((value) => value.trim().toLocaleLowerCase('fr-FR'));
  const columns = PRICE_HEADERS.map((header) => headers.indexOf(header.toLocaleLowerCase('fr-FR')));
  if (columns.some((column) => column < 0)) throw new GoogleSheetsError('La feuille Tarifs doit conserver ses cinq colonnes d’en-tête.');
  const parsed: SheetPriceRow[] = [];
  for (const [index, cells] of rows.slice(1).entries()) {
    const value = (column: number) => (cells[column] ?? '').trim();
    const name = value(columns[0]!);
    if (!name) continue;
    const priceCents = parseSheetMoney(value(columns[2]!));
    const vatRate = Number(value(columns[4]!));
    if (name.length > 160 || priceCents === null || !Number.isInteger(vatRate) || vatRate < 0 || vatRate > 100) {
      throw new GoogleSheetsError(`Ligne ${index + 2} de Tarifs invalide : vérifiez le nom, le prix HT et la TVA.`);
    }
    parsed.push({
      name,
      description: value(columns[1]!).slice(0, 500),
      priceCents,
      unit: value(columns[3]!).slice(0, 40) || 'forfait',
      vatRate,
      row: index + 2,
    });
  }
  return parsed;
}

export async function replacePriceSheet(accessToken: string, spreadsheetId: string, rows: SheetPriceRow[]) {
  await ensureQuoteSheets(accessToken, spreadsheetId);
  const values = [
    PRICE_HEADERS,
    ...rows.map((row) => [
      row.name, row.description, (row.priceCents / 100).toFixed(2).replace('.', ','),
      row.unit, String(row.vatRate),
    ]),
  ];
  await sheetsRequest(accessToken, `${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`${PRICE_SHEET}!A1:E1001`)}?valueInputOption=RAW`, {
    method: 'PUT',
    body: JSON.stringify({ values }),
  });
}

export async function appendQuoteToSheet(
  accessToken: string,
  spreadsheetId: string,
  values: (string | number)[],
) {
  await ensureQuoteSheets(accessToken, spreadsheetId);
  await sheetsRequest(accessToken, `${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(`${QUOTE_SHEET}!A:F`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
    method: 'POST',
    body: JSON.stringify({ values: [values] }),
  });
}
