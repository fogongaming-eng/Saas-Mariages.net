import 'server-only';

import type { BusinessProfile, Lead, Quote, QuoteLine, Team } from '@/lib/db/schema';
import { formatVatRate } from './vat';

const euro = (cents: number) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(cents / 100);
const date = (day: string) => new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));

function escapePdfText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

// Texte du PDF en octets WinAnsi (CP1252), l'encodage déclaré pour Helvetica : sans lui, la police standard lit les
// octets dans son encodage propre (« é » devenait « Ø », « € » « ‹ », l'espace fine d'Intl « / »). Les caractères de
// 0x80 à 0x9F de CP1252 (euro, apostrophes et guillemets typographiques, tirets, points de suspension, œ…) ont leur
// octet ; les espaces fines ou insécables deviennent l'espace insécable ; un caractère de contrôle, une espace ; le
// reste, « ? ». Chaque caractère de la chaîne rendue vaut un octet (écrit tel quel par Buffer.from(…, 'latin1')).
const CP1252: Record<number, number> = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88,
  0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93,
  0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b,
  0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f, 0x202f: 0xa0, 0x2009: 0xa0, 0x2007: 0xa0, 0x2008: 0xa0,
};
export function toWinAnsi(value: string): string {
  let out = '';
  for (const character of value.normalize('NFC')) {
    const code = character.codePointAt(0)!;
    const byte = code < 0x20 || code === 0x7f ? 0x20 : code < 0x80 || (code >= 0xa0 && code <= 0xff) ? code : CP1252[code] ?? 0x3f;
    out += String.fromCharCode(byte);
  }
  return out;
}

const STATUS_LABELS: Record<string, string> = { BROUILLON: 'Brouillon', 'ENVOYÉ': 'Envoyé', VU: 'Vu par le client', 'SIGNÉ': 'Signé' };
/** Lignes par page : de 790 à 48 points, 14 points d'interligne ; le numéro de page reste au pied. */
const LINES_PER_PAGE = 54;

export async function renderQuotePdf(input: {
  quote: Quote;
  lead: Lead;
  team: Team;
  profile: BusinessProfile | null;
}): Promise<Buffer> {
  const { quote, lead, team, profile } = input;
  const lines = quote.lines as QuoteLine[];
  const number = `DEV-${team.id}-${quote.id}`;
  const createdDay = quote.createdAt.toISOString().slice(0, 10);

  const textLines: string[] = [];
  const push = (value: string) => textLines.push(value);
  push(team.name);
  if (profile?.trade) push(profile.trade);
  if (profile?.city) push(profile.city);
  if (profile?.replyEmail) push(profile.replyEmail);
  push('');
  push('DEVIS');
  push(`${number} - établi le ${date(createdDay)}`);
  push(`Valable jusqu'au ${date(quote.validUntil)}`);
  push(`Statut : ${STATUS_LABELS[quote.status ?? 'BROUILLON'] ?? quote.status}`);
  push('');
  push('Destinataire');
  push(lead.coupleName);
  if (lead.email) push(lead.email);
  if (lead.phone) push(lead.phone);
  if (lead.location) push(lead.location);
  if (lead.weddingDate) push(`Date du mariage : ${date(lead.weddingDate)}`);
  if (lead.guests) push(`${lead.guests} invités`);
  push('');
  push('Détail des prestations');
  push('Prestation | Qté | Prix unitaire HT | TVA | Total HT');
  for (const line of lines) {
    push(`${line.name} | ${line.quantity} ${line.unit} | ${euro(line.unitPriceCents)} | ${formatVatRate(line.vatRate)} | ${euro(line.quantity * line.unitPriceCents)}`);
  }
  push('');
  push(`Total HT : ${euro(quote.subtotalCents)}`);
  if (quote.discountCents > 0) push(`Remise (${quote.discountPercent} %) : - ${euro(quote.discountCents)}`);
  const taxRateLines = new Map<number, number>();
  for (const line of lines) {
    const net = line.quantity * line.unitPriceCents;
    const discount = Math.round(net * quote.discountPercent / 100);
    taxRateLines.set(line.vatRate, (taxRateLines.get(line.vatRate) ?? 0) + Math.round(((net - discount) * line.vatRate) / 100));
  }
  for (const [rate, cents] of taxRateLines) push(`TVA ${formatVatRate(rate)} : ${euro(cents)}`);
  push(`Total TTC : ${euro(quote.totalCents)}`);
  push('');
  push('Ce document est un devis à relire et à valider avant transmission au client.');

  // Build a minimal valid PDF: one page per LINES_PER_PAGE lines, text in WinAnsi for the standard Helvetica font.
  const pages: string[][] = [];
  for (let start = 0; start < textLines.length; start += LINES_PER_PAGE) pages.push(textLines.slice(start, start + LINES_PER_PAGE));
  if (!pages.length) pages.push([]);
  const pageCount = pages.length;
  // Objects: 1 catalog, 2 page tree, 3 font, then for each page its page object (4 + 2i) and content stream (5 + 2i).
  const objects: string[] = [];
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push(`2 0 obj\n<< /Type /Pages /Kids [${pages.map((_, i) => `${4 + 2 * i} 0 R`).join(' ')}] /Count ${pageCount} >>\nendobj\n`);
  objects.push('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n');
  pages.forEach((pageLines, i) => {
    const content: string[] = ['BT', '/F1 10 Tf', '14 TL', '50 790 Td'];
    for (const line of pageLines) content.push(`(${escapePdfText(toWinAnsi(line))}) Tj T*`);
    content.push('ET');
    if (pageCount > 1) content.push('BT', '/F1 8 Tf', '50 30 Td', `(Page ${i + 1} / ${pageCount}) Tj`, 'ET');
    const stream = content.join('\n');
    objects.push(`${4 + 2 * i} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + 2 * i} 0 R >>\nendobj\n`);
    objects.push(`${5 + 2 * i} 0 obj\n<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream\nendobj\n`);
  });

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const object of objects) {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += object;
  }
  const xrefOffset = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, 'latin1');
}

export const renderQuoteDocumentPdf = renderQuotePdf;
