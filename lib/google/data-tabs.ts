// Onglets « Demandes » et « E-mails » du tableur Aumatly, remplis automatiquement avec les données du compte.
// Fichier pur (ni base ni réseau) : il construit les lignes et la mise à jour Google Sheets, et se teste seul.
// Les valeurs partent comme valeurs brutes (jamais comme formules) : un objet d'e-mail commençant par « = » reste du texte.
import { SOURCE_LABELS, STATUS_META } from '@/components/app/lead-status';
import type { LeadStatus, MailCategory } from '@/lib/db/schema';

export const DATA_TABS = { leads: 'Demandes', mails: 'E-mails' } as const;
export type DataTab = keyof typeof DATA_TABS;

export const LEAD_HEADERS = ['Reçue le', 'Client', 'E-mail', 'Téléphone', 'Date du mariage', 'Lieu', 'Invités', 'Budget (€)', 'Statut', 'Source', 'Message', 'Fiche Aumatly'] as const;
export const MAIL_HEADERS = ['Reçu le', 'Expéditeur', 'Objet', 'Catégorie', 'Rangé par', 'Raison du tri', 'Libellé Gmail', 'Demande liée', 'Ouvrir dans Gmail'] as const;

/** Au-delà, les plus anciennes lignes restent dans Aumatly (export complet dans Paramètres › Mes données). */
export const MAX_DATA_ROWS = 5000;
/** Google Sheets refuse un envoi de plus de 10 Mo : la mise à jour reste sous 8 Mo. */
export const MAX_BATCH_BYTES = 8_000_000;

/**
 * Lignes gardées pour tenir dans `limit` octets : les plus récentes (en tête) d'abord, les plus anciennes laissées de côté
 * par tranches d'un quart. `build` rend l'envoi complet pour un jeu de lignes ; au moins `floor` lignes sont gardées.
 */
export function fitRows<T>(rows: T[], build: (rows: T[]) => string, limit = MAX_BATCH_BYTES, floor = 100): { rows: T[]; body: string } {
  let kept = rows;
  let body = build(kept);
  while (Buffer.byteLength(body) > limit && kept.length > floor) {
    kept = kept.slice(0, Math.max(floor, Math.floor(kept.length * 0.75)));
    body = build(kept);
  }
  return { rows: kept, body };
}
/** Avertissement affiché par Google Sheets avant de modifier ces onglets : ils sont réécrits à chaque mise à jour. */
export const PROTECTION_NOTE = 'Rempli automatiquement par Aumatly : vos modifications ici seraient remplacées à la prochaine mise à jour.';

const MESSAGE_MAX = 2000;
const TIME_ZONE = 'Europe/Paris';

const CATEGORY_LABELS: Record<MailCategory, string> = {
  demande: 'Demande', couple: 'Conversation', administratif: 'Administratif', publicite: 'Publicité', autre: 'Autre',
};
const DECIDED_LABELS: Record<string, string> = { regle: 'Règle', ia: 'IA', defaut: 'Par défaut' };

const LEAD_WIDTHS = [130, 180, 210, 120, 120, 150, 70, 90, 110, 110, 360, 120];
const MAIL_WIDTHS = [130, 230, 320, 120, 90, 280, 110, 170, 130];

/** Une cellule : texte, nombre (date, montant…) ou lien. `null` = cellule vide. */
export type DataCell =
  | { text: string }
  | { number: number; format: 'datetime' | 'date' | 'euros' | 'integer' }
  | { link: string; label: string }
  | null;

export type LeadRowInput = {
  id: number; coupleName: string; email: string | null; phone: string | null; weddingDate: string | null;
  location: string | null; guests: number | null; budget: number | null; status: LeadStatus; source: string;
  message: string | null; createdAt: Date;
};
export type MailRowInput = {
  gmailId: string; sender: string | null; subject: string | null; receivedAt: Date | null; createdAt: Date;
  category: MailCategory; decidedBy: string; reason: string | null; labeled: boolean;
  coupleName: string | null; mailbox: string | null;
};

const EPOCH = Date.UTC(1899, 11, 30);
const DAY = 86_400_000;

/** Date et heure telles qu'affichées à Paris, en nombre de jours façon tableur (triable et filtrable dans Sheets). */
export function sheetDateTime(date: Date, timeZone = TIME_ZONE): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((item) => item.type === type)?.value ?? 0);
  const local = Date.UTC(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'), part('second'));
  return Math.round(((local - EPOCH) / DAY) * 86_400) / 86_400;
}

/** Jour du calendrier (AAAA-MM-JJ) en nombre de jours façon tableur ; `null` si la date est illisible. */
export function sheetDate(value: string | null): number | null {
  const match = value ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) : null;
  return match ? (Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) - EPOCH) / DAY : null;
}

const text = (value: string | null | undefined): DataCell => (value && value.trim() ? { text: value.trim() } : null);

/** Une ligne par demande, la plus récente en premier. */
export function leadRows(leads: LeadRowInput[], baseUrl: string): DataCell[][] {
  const base = baseUrl.replace(/\/$/, '');
  return [...leads]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id - a.id)
    .slice(0, MAX_DATA_ROWS)
    .map((lead) => {
      const wedding = sheetDate(lead.weddingDate);
      return [
        { number: sheetDateTime(lead.createdAt), format: 'datetime' },
        text(lead.coupleName),
        text(lead.email),
        text(lead.phone),
        wedding === null ? null : { number: wedding, format: 'date' },
        text(lead.location),
        lead.guests == null ? null : { number: lead.guests, format: 'integer' },
        lead.budget == null ? null : { number: lead.budget, format: 'euros' },
        { text: STATUS_META[lead.status]?.label ?? lead.status },
        { text: SOURCE_LABELS[lead.source] ?? lead.source },
        text(lead.message ? lead.message.slice(0, MESSAGE_MAX) : null),
        { link: `${base}/dashboard/demandes/${lead.id}`, label: 'Ouvrir la fiche' },
      ];
    });
}

/** Une ligne par e-mail trié, le plus récent en premier. Le contenu des e-mails reste dans Gmail. */
/** Lien qui ouvre l'e-mail dans Gmail, dans la bonne boîte quand plusieurs comptes Google sont ouverts. */
export const gmailLink = (mailbox: string, gmailId: string) =>
  `https://mail.google.com/mail/?authuser=${encodeURIComponent(mailbox)}#all/${encodeURIComponent(gmailId)}`;

export function mailRows(mails: MailRowInput[]): DataCell[][] {
  const at = (mail: MailRowInput) => (mail.receivedAt ?? mail.createdAt).getTime();
  return [...mails]
    .sort((a, b) => at(b) - at(a))
    .slice(0, MAX_DATA_ROWS)
    .map((mail) => [
      { number: sheetDateTime(mail.receivedAt ?? mail.createdAt), format: 'datetime' },
      text(mail.sender),
      text(mail.subject) ?? { text: '(sans objet)' },
      { text: CATEGORY_LABELS[mail.category] ?? mail.category },
      { text: DECIDED_LABELS[mail.decidedBy] ?? mail.decidedBy },
      text(mail.reason),
      { text: mail.labeled ? 'Posé' : 'À reposer' },
      text(mail.coupleName),
      mail.mailbox
        ? { link: gmailLink(mail.mailbox, mail.gmailId), label: 'Ouvrir' }
        : null,
    ]);
}

const PATTERNS = {
  datetime: { type: 'DATE_TIME', pattern: 'dd/mm/yyyy hh:mm' },
  date: { type: 'DATE', pattern: 'dd/mm/yyyy' },
  euros: { type: 'CURRENCY', pattern: '#,##0 "€"' },
  integer: { type: 'NUMBER', pattern: '0' },
} as const;

// Format de chaque colonne de nombres : posé une fois par colonne (et non cellule par cellule), pour une requête légère.
const COLUMN_FORMATS: Record<DataTab, Partial<Record<number, keyof typeof PATTERNS>>> = {
  leads: { 0: 'datetime', 4: 'date', 6: 'integer', 7: 'euros' },
  mails: { 0: 'datetime' },
};

/** Cellule au format de l'API Google Sheets : valeur brute (jamais une formule), lien éventuel. */
export function toGoogleCell(cell: DataCell): Record<string, unknown> {
  if (!cell) return {};
  if ('text' in cell) return { userEnteredValue: { stringValue: cell.text } };
  if ('number' in cell) return { userEnteredValue: { numberValue: cell.number } };
  return { userEnteredValue: { stringValue: cell.label }, userEnteredFormat: { textFormat: { link: { uri: cell.link } } } };
}

export type ExistingTab = { sheetId: number; title: string; index: number; rowCount: number; protectedDescriptions: string[] };

/**
 * Mise à jour complète d'un onglet en une requête : la grille est ajustée, les cellules réécrites depuis A1 et tout ce
 * qui dépasse est effacé (plage ouverte). L'onglet est créé s'il manque, puis protégé par un simple avertissement.
 */
export function tabRequests(tab: DataTab, rows: DataCell[][], existing: ExistingTab | undefined, newSheet: { sheetId: number; index: number }): { sheetId: number; requests: Record<string, unknown>[] } {
  const headers = tab === 'leads' ? LEAD_HEADERS : MAIL_HEADERS;
  const widths = tab === 'leads' ? LEAD_WIDTHS : MAIL_WIDTHS;
  const sheetId = existing?.sheetId ?? newSheet.sheetId;
  const gridProperties = { rowCount: Math.max(rows.length + 1, 2), columnCount: headers.length, frozenRowCount: 1 };
  const requests: Record<string, unknown>[] = [];
  if (existing) {
    requests.push({ updateSheetProperties: { properties: { sheetId, gridProperties }, fields: 'gridProperties.rowCount,gridProperties.columnCount,gridProperties.frozenRowCount' } });
  } else {
    requests.push({ addSheet: { properties: { sheetId, title: DATA_TABS[tab], index: newSheet.index, gridProperties } } });
    widths.forEach((pixelSize, index) => requests.push({
      updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: index, endIndex: index + 1 }, properties: { pixelSize }, fields: 'pixelSize' },
    }));
  }
  const header = headers.map((label) => ({ userEnteredValue: { stringValue: label }, userEnteredFormat: { textFormat: { bold: true } } }));
  requests.push({
    updateCells: {
      range: { sheetId, startRowIndex: 0, startColumnIndex: 0 },
      rows: [{ values: header }, ...rows.map((row) => ({ values: row.map(toGoogleCell) }))],
      fields: 'userEnteredValue,userEnteredFormat',
    },
  });
  if (rows.length > 0) {
    for (const [column, format] of Object.entries(COLUMN_FORMATS[tab])) {
      const index = Number(column);
      requests.push({
        repeatCell: {
          range: { sheetId, startRowIndex: 1, endRowIndex: rows.length + 1, startColumnIndex: index, endColumnIndex: index + 1 },
          cell: { userEnteredFormat: { numberFormat: PATTERNS[format!] } },
          fields: 'userEnteredFormat.numberFormat',
        },
      });
    }
  }
  if (!existing?.protectedDescriptions.includes(PROTECTION_NOTE)) {
    requests.push({ addProtectedRange: { protectedRange: { range: { sheetId }, description: PROTECTION_NOTE, warningOnly: true } } });
  }
  return { sheetId, requests };
}

/** Nom libre pour la copie de sauvegarde d'un onglet existant (« Demandes (archive) », puis « (archive 2) »…). */
export function archiveTitle(base: string, taken: string[]): string {
  const used = new Set(taken);
  for (let n = 1; n < 100; n++) {
    const candidate = n === 1 ? `${base} (archive)` : `${base} (archive ${n})`;
    if (!used.has(candidate)) return candidate;
  }
  return `${base} (archive ${Date.now()})`;
}
