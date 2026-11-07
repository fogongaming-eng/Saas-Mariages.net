import 'server-only';

import type { BusinessProfile, Lead, Quote, QuoteLine, Team } from '@/lib/db/schema';
import { formatVatRate } from './vat';

const euro = (cents: number) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(cents / 100);
const date = (day: string) => new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));

function escapePdfText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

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
  push(`${number} - etabli le ${date(createdDay)}`);
  push(`Valable jusqu'au ${date(quote.validUntil)}`);
  push(`Statut : ${quote.status ?? 'BROUILLON'}`);
  push('');
  push('Destinataire');
  push(lead.coupleName);
  if (lead.email) push(lead.email);
  if (lead.phone) push(lead.phone);
  if (lead.location) push(lead.location);
  if (lead.weddingDate) push(`Date du mariage : ${date(lead.weddingDate)}`);
  if (lead.guests) push(`${lead.guests} invites`);
  push('');
  push('Detail des prestations');
  push('Prestation | Qte | Prix unitaire HT | TVA | Total HT');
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
  push('Ce document est un devis a relire et a valider avant transmission au client.');

  // Build a minimal valid PDF.
  const content: string[] = [];
  content.push('BT');
  content.push('/F1 10 Tf');
  content.push('14 TL');
  content.push('50 790 Td');
  for (const line of textLines) {
    content.push(`(${escapePdfText(line)}) Tj T*`);
  }
  content.push('ET');
  const stream = content.join('\n');

  const objects: string[] = [];
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');
  objects.push('3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n');
  objects.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n');
  objects.push(`5 0 obj\n<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream\nendobj\n`);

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
