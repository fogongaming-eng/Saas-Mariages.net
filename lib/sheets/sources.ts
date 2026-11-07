// Contenu des tableaux remplis par Aumatly (pur, testé seul) : colonnes, formats et lignes, à partir des vraies données
// de l'espace. Les valeurs partent comme valeurs brutes, jamais comme formules : un nom commençant par « = » reste du texte.
import { STATUS_META } from '@/components/app/lead-status';
import { sheetDate, sheetDateTime, type DataCell } from '@/lib/google/data-tabs';
import type { LeadStatus, QuoteStatus, SheetSource, WorkTaskStatus } from '@/lib/db/schema';

export type ColumnFormat = 'date' | 'datetime' | 'euros' | 'integer' | 'percent';
export type TableColumn = { header: string; width: number; format?: ColumnFormat };

/** Au-delà, les plus anciennes lignes restent dans Aumatly (export complet dans Paramètres › Mes données). */
export const MAX_TABLE_ROWS = 5000;

export const SOURCE_LABELS: Record<SheetSource, { title: string; tab: string; one: string; many: string; none: string; description: string; threshold: number }> = {
  clients: { title: 'Suivi des clients', tab: 'Clients', one: 'client', many: 'clients', none: 'aucun client pour l’instant', description: 'Vos clients, la date et le lieu de leur événement, le budget, le statut et le dernier contact.', threshold: 3 },
  devis: { title: 'Suivi des devis', tab: 'Devis', one: 'devis', many: 'devis', none: 'aucun devis pour l’instant', description: 'Chaque devis, son client, son statut, son montant et sa validité.', threshold: 2 },
  prestations: { title: 'Prestations', tab: 'Prestations', one: 'prestation', many: 'prestations', none: 'aucune prestation pour l’instant', description: 'Votre bibliothèque de prestations : catégorie, prix, unité, TVA, durée et description.', threshold: 3 },
  taches: { title: 'Tâches de l’équipe', tab: 'Tâches', one: 'tâche', many: 'tâches', none: 'aucune tâche pour l’instant', description: 'Les tâches de chacun : pour qui, le client, le créneau, la durée et l’état.', threshold: 3 },
};

export const SOURCE_COLUMNS: Record<SheetSource, TableColumn[]> = {
  clients: [
    { header: 'Client', width: 200 }, { header: 'Date de l’événement', width: 140, format: 'date' }, { header: 'Lieu', width: 170 },
    { header: 'Invités', width: 80, format: 'integer' }, { header: 'Budget (€)', width: 100, format: 'euros' }, { header: 'Statut', width: 120 },
    { header: 'E-mail', width: 210 }, { header: 'Téléphone', width: 130 }, { header: 'Dernier contact', width: 140, format: 'datetime' },
    { header: 'Fiche Aumatly', width: 120 },
  ],
  devis: [
    { header: 'N° devis', width: 80, format: 'integer' }, { header: 'Client', width: 200 }, { header: 'Statut', width: 110 },
    { header: 'Total TTC (€)', width: 120, format: 'euros' }, { header: 'Créé le', width: 140, format: 'datetime' },
    { header: 'Valable jusqu’au', width: 130, format: 'date' }, { header: 'Fiche du client', width: 130 },
  ],
  prestations: [
    { header: 'Prestation', width: 220 }, { header: 'Catégorie', width: 140 }, { header: 'Prix HT (€)', width: 110, format: 'euros' },
    { header: 'Unité', width: 110 }, { header: 'TVA (%)', width: 80, format: 'percent' }, { header: 'Durée', width: 90 },
    { header: 'Description', width: 360 }, { header: 'Formules', width: 260 }, { header: 'Options', width: 260 }, { header: 'Conditions', width: 300 },
  ],
  taches: [
    { header: 'Tâche', width: 230 }, { header: 'Pour', width: 150 }, { header: 'Client', width: 180 },
    { header: 'Début', width: 140, format: 'datetime' }, { header: 'Fin', width: 140, format: 'datetime' }, { header: 'Durée', width: 90 },
    { header: 'État', width: 110 }, { header: 'À terminer pour', width: 140, format: 'datetime' },
  ],
};

/** Formats de nombres de Google Sheets, posés une fois par colonne. */
export const NUMBER_PATTERNS: Record<ColumnFormat, { type: string; pattern: string }> = {
  datetime: { type: 'DATE_TIME', pattern: 'dd/mm/yyyy hh:mm' },
  date: { type: 'DATE', pattern: 'dd/mm/yyyy' },
  euros: { type: 'CURRENCY', pattern: '#,##0.00 "€"' },
  integer: { type: 'NUMBER', pattern: '0' },
  percent: { type: 'NUMBER', pattern: '0 "%"' },
};

export type ClientRow = { id: number; name: string; eventDate: string | null; location: string | null; guests: number | null; budget: number | null; status: LeadStatus; email: string | null; phone: string | null; lastContact: Date | null };
export type QuoteRow = { id: number; leadId: number; client: string | null; status: QuoteStatus; totalCents: number; createdAt: Date; validUntil: string | null };
export type PriceRow = {
  name: string; category: string | null; priceCents: number; unit: string; vatRate: number; durationMinutes: number | null; description: string | null;
  variants?: { name: string; priceCents: number }[]; options?: { name: string; priceCents: number }[]; conditions?: string | null;
};
export type TaskRow = { title: string; assignee: string | null; client: string | null; start: Date | null; end: Date | null; minutes: number | null; status: WorkTaskStatus; deadline: Date | null };

const QUOTE_STATUS: Record<QuoteStatus, string> = { BROUILLON: 'Brouillon', ENVOYÉ: 'Envoyé', VU: 'Vu', SIGNÉ: 'Signé' };
const TASK_STATUS: Record<WorkTaskStatus, string> = { a_faire: 'À faire', en_cours: 'En cours', terminee: 'Terminée' };

const text = (value: string | null | undefined): DataCell => (value && value.trim() ? { text: value.trim() } : null);
const number = (value: number | null | undefined, format: 'integer' | 'euros'): DataCell => (value == null || !Number.isFinite(value) ? null : { number: value, format });
const day = (value: string | null | undefined): DataCell => {
  const serial = sheetDate(value ? value.slice(0, 10) : null);
  return serial === null ? null : { number: serial, format: 'date' };
};
const moment = (value: Date | null | undefined): DataCell => (value ? { number: sheetDateTime(value), format: 'datetime' } : null);
const percent = (value: number): DataCell => ({ number: value, format: 'integer' });

/** Durée lisible (« 45 min », « 2 h 30 ») : du texte, comme dans Aumatly. */
export function durationLabel(minutes: number | null | undefined): string {
  if (!minutes || minutes <= 0) return '';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${String(rest).padStart(2, '0')}` : `${hours} h`;
}

const link = (url: string, label: string): DataCell => ({ link: url, label });

export function clientRows(rows: ClientRow[], baseUrl: string): DataCell[][] {
  const base = baseUrl.replace(/\/$/, '');
  return rows.slice(0, MAX_TABLE_ROWS).map((row) => [
    text(row.name), day(row.eventDate), text(row.location), number(row.guests, 'integer'), number(row.budget, 'euros'),
    { text: STATUS_META[row.status]?.label ?? row.status }, text(row.email), text(row.phone), moment(row.lastContact),
    link(`${base}/dashboard/clients/${row.id}`, 'Ouvrir la fiche'),
  ]);
}

export function quoteRows(rows: QuoteRow[], baseUrl: string): DataCell[][] {
  const base = baseUrl.replace(/\/$/, '');
  return rows.slice(0, MAX_TABLE_ROWS).map((row) => [
    { number: row.id, format: 'integer' }, text(row.client), { text: QUOTE_STATUS[row.status] ?? row.status }, number(row.totalCents / 100, 'euros'),
    moment(row.createdAt), day(row.validUntil), link(`${base}/dashboard/clients/${row.leadId}`, 'Ouvrir la fiche'),
  ]);
}

/** « Demi-journée : 650,00 € ; Journée : 1200,00 € » (texte : identique partout, quel que soit le réglage du tableur). */
const extrasText = (extras: { name: string; priceCents: number }[] | undefined) =>
  (extras ?? []).map((extra) => `${extra.name} : ${(extra.priceCents / 100).toFixed(2).replace('.', ',')} €`).join(' ; ');

export function priceRows(rows: PriceRow[]): DataCell[][] {
  return rows.slice(0, MAX_TABLE_ROWS).map((row) => [
    text(row.name), text(row.category), number(row.priceCents / 100, 'euros'), text(row.unit), percent(row.vatRate),
    text(durationLabel(row.durationMinutes)), text(row.description), text(extrasText(row.variants)), text(extrasText(row.options)), text(row.conditions),
  ]);
}

export function taskRows(rows: TaskRow[]): DataCell[][] {
  return rows.slice(0, MAX_TABLE_ROWS).map((row) => [
    text(row.title), text(row.assignee), text(row.client), moment(row.start), moment(row.end), text(durationLabel(row.minutes)),
    { text: TASK_STATUS[row.status] ?? row.status }, moment(row.deadline),
  ]);
}

/** Colonnes d'un modèle saisies par le prestataire : une par ligne ou séparées par des virgules, sans doublon ni vide. */
export function parseColumns(input: string): string[] {
  const seen = new Set<string>();
  return input.split(/[\n,;]+/).map((column) => column.trim().slice(0, 60)).filter((column) => {
    const key = column.toLocaleLowerCase('fr-FR');
    if (!column || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 26);
}

/**
 * Mise à jour complète de l'onglet tenu par Aumatly, en une requête : grille ajustée, en-têtes en gras, première ligne
 * figée, cellules de ses colonnes réécrites depuis A1 (les lignes en trop sont effacées ; les colonnes ajoutées à droite
 * par le prestataire ne sont pas touchées), formats par colonne et largeurs à la création.
 * `warning` : avertissement de Google Sheets avant toute modification (onglet réécrit à chaque mise à jour).
 */
export function tableRequests(input: {
  sheetId: number; columns: { header: string; width?: number; format?: ColumnFormat }[]; rows: DataCell[][];
  title?: string; fresh: boolean; warning?: string | null; minRows?: number; minColumns?: number;
}): Record<string, unknown>[] {
  const { sheetId, columns, rows } = input;
  const gridProperties = {
    rowCount: Math.max(rows.length + 1, input.minRows ?? 2),
    columnCount: Math.max(columns.length, input.minColumns ?? 0, 1),
    frozenRowCount: 1,
  };
  const requests: Record<string, unknown>[] = [{
    updateSheetProperties: {
      properties: { sheetId, gridProperties, ...(input.title ? { title: input.title } : {}) },
      fields: ['gridProperties.rowCount', 'gridProperties.columnCount', 'gridProperties.frozenRowCount', ...(input.title ? ['title'] : [])].join(','),
    },
  }];
  if (input.fresh) {
    columns.forEach((column, index) => {
      if (!column.width) return;
      requests.push({ updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: index, endIndex: index + 1 }, properties: { pixelSize: column.width }, fields: 'pixelSize' } });
    });
  }
  const header = columns.map((column) => ({ userEnteredValue: { stringValue: column.header }, userEnteredFormat: { textFormat: { bold: true } } }));
  requests.push({
    updateCells: {
      range: { sheetId, startRowIndex: 0, startColumnIndex: 0, endColumnIndex: columns.length },
      rows: [{ values: header }, ...rows.map((row) => ({ values: row.map(googleCell) }))],
      fields: 'userEnteredValue,userEnteredFormat',
    },
  });
  if (rows.length) {
    columns.forEach((column, index) => {
      if (!column.format) return;
      // Un taux à virgule (5,5 %) garde sa décimale ; sinon « 20 % », sans zéro inutile.
      const decimal = column.format === 'percent' && rows.some((row) => { const cell = row[index]; return Boolean(cell && 'number' in cell && !Number.isInteger(cell.number)); });
      requests.push({
        repeatCell: {
          range: { sheetId, startRowIndex: 1, endRowIndex: rows.length + 1, startColumnIndex: index, endColumnIndex: index + 1 },
          cell: { userEnteredFormat: { numberFormat: decimal ? { type: 'NUMBER', pattern: '0.0# "%"' } : NUMBER_PATTERNS[column.format] } },
          fields: 'userEnteredFormat.numberFormat',
        },
      });
    });
  }
  if (input.warning) requests.push({ addProtectedRange: { protectedRange: { range: { sheetId }, description: input.warning, warningOnly: true } } });
  return requests;
}

/** Cellule au format de l'API Google Sheets : valeur brute (jamais une formule), lien éventuel. */
function googleCell(cell: DataCell): Record<string, unknown> {
  if (!cell) return {};
  if ('text' in cell) return { userEnteredValue: { stringValue: cell.text } };
  if ('number' in cell) return { userEnteredValue: { numberValue: cell.number } };
  return { userEnteredValue: { stringValue: cell.label }, userEnteredFormat: { textFormat: { link: { uri: cell.link } } } };
}
