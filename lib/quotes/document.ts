import { AlignmentType, BorderStyle, Document, HeadingLevel, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } from 'docx';
import type { BusinessProfile, Lead, Quote, QuoteLine, Team } from '@/lib/db/schema';
import { formatVatRate } from './vat';

const euro = (cents: number) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(cents / 100);
const date = (day: string) => new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));
const cellBorders = {
  top: { style: BorderStyle.SINGLE, size: 1, color: 'D9DEE7' },
  bottom: { style: BorderStyle.SINGLE, size: 1, color: 'D9DEE7' },
  left: { style: BorderStyle.SINGLE, size: 1, color: 'D9DEE7' },
  right: { style: BorderStyle.SINGLE, size: 1, color: 'D9DEE7' },
};

function cell(text: string, options: { bold?: boolean; right?: boolean; header?: boolean } = {}) {
  return new TableCell({
    borders: cellBorders,
    shading: options.header ? { fill: 'F3F4F6' } : undefined,
    width: { size: 20, type: WidthType.PERCENTAGE },
    margins: { top: 100, bottom: 100, left: 120, right: 120 },
    children: [new Paragraph({
      alignment: options.right ? AlignmentType.RIGHT : AlignmentType.LEFT,
      children: [new TextRun({ text, bold: options.bold || options.header, size: 18 })],
    })],
  });
}

export async function renderQuoteDocument(input: {
  quote: Quote;
  lead: Lead;
  team: Team;
  profile: BusinessProfile | null;
}): Promise<Buffer> {
  const { quote, lead, team, profile } = input;
  const lines = quote.lines as QuoteLine[];
  const number = `DEV-${team.id}-${quote.id}`;
  const createdDay = quote.createdAt.toISOString().slice(0, 10);
  const rows = [
    new TableRow({
      tableHeader: true,
      children: [
        cell('Prestation', { header: true }),
        cell('Quantité', { header: true, right: true }),
        cell('Prix unitaire HT', { header: true, right: true }),
        cell('TVA', { header: true, right: true }),
        cell('Total HT', { header: true, right: true }),
      ],
    }),
    ...lines.map((line) => new TableRow({
      children: [
        cell(line.name),
        cell(`${line.quantity} ${line.unit}`, { right: true }),
        cell(euro(line.unitPriceCents), { right: true }),
        cell(formatVatRate(line.vatRate), { right: true }),
        cell(euro(line.quantity * line.unitPriceCents), { right: true }),
      ],
    })),
  ];
  const businessDetails = [
    profile?.trade,
    profile?.city,
    profile?.replyEmail,
    profile?.signature,
  ].filter((value): value is string => Boolean(value?.trim()));
  const clientDetails = [
    lead.email,
    lead.phone,
    lead.location,
    lead.weddingDate ? `Date du mariage : ${date(lead.weddingDate)}` : null,
    lead.guests ? `${lead.guests} invités` : null,
  ].filter((value): value is string => Boolean(value));
  const taxRateLines = new Map<number, number>();
  for (const line of lines) {
    const net = line.quantity * line.unitPriceCents;
    const discount = Math.round(net * quote.discountPercent / 100);
    taxRateLines.set(line.vatRate, (taxRateLines.get(line.vatRate) ?? 0) + Math.round(((net - discount) * line.vatRate) / 100));
  }
  const document = new Document({
    creator: team.name,
    title: `Devis ${number} — ${lead.coupleName}`,
    description: `Devis préparé par ${team.name} pour validation par le prestataire.`,
    sections: [{
      properties: { page: { margin: { top: 900, right: 900, bottom: 900, left: 900 } } },
      children: [
        new Paragraph({ text: team.name, heading: HeadingLevel.TITLE }),
        ...businessDetails.map((detail) => new Paragraph({ children: [new TextRun({ text: detail, size: 20, color: '555555' })] })),
        new Paragraph({ text: 'DEVIS', heading: HeadingLevel.HEADING_1, spacing: { before: 360, after: 120 } }),
        new Paragraph({ children: [new TextRun({ text: `${number} · établi le ${date(createdDay)}`, bold: true })] }),
        new Paragraph({ text: `Valable jusqu’au ${date(quote.validUntil)}`, spacing: { after: 240 } }),
        new Paragraph({ text: 'Destinataire', heading: HeadingLevel.HEADING_2 }),
        new Paragraph({ children: [new TextRun({ text: lead.coupleName, bold: true })] }),
        ...clientDetails.map((detail) => new Paragraph({ text: detail })),
        new Paragraph({ text: 'Détail des prestations', heading: HeadingLevel.HEADING_2, spacing: { before: 300, after: 100 } }),
        new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows }),
        new Paragraph({ text: `Total HT : ${euro(quote.subtotalCents)}`, alignment: AlignmentType.RIGHT, spacing: { before: 220 } }),
        ...(quote.discountCents > 0 ? [new Paragraph({ text: `Remise (${quote.discountPercent} %) : − ${euro(quote.discountCents)}`, alignment: AlignmentType.RIGHT })] : []),
        ...[...taxRateLines].map(([rate, cents]) => new Paragraph({ text: `TVA ${formatVatRate(rate)} : ${euro(cents)}`, alignment: AlignmentType.RIGHT })),
        new Paragraph({
          alignment: AlignmentType.RIGHT,
          spacing: { before: 100, after: 240 },
          children: [new TextRun({ text: `Total TTC : ${euro(quote.totalCents)}`, bold: true, size: 28, color: '111827' })],
        }),
        new Paragraph({ children: [new TextRun({ text: 'Ce document est un devis à relire et à valider avant transmission au client.', italics: true })], spacing: { before: 240 } }),
      ],
    }],
  });
  return Packer.toBuffer(document);
}
