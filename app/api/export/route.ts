import { asc, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { db } from '@/lib/db/drizzle';
import { blockedDates, businessProfiles, leads, mailItems, priceItems, quotes, teams } from '@/lib/db/schema';
import { renderCsv } from '@/lib/export/csv';
import { formatVatRate } from '@/lib/quotes/vat';
import { requireTeam } from '@/lib/team';

export const dynamic = 'force-dynamic';

const HEADERS = ['Type', 'Identifiant', 'Date', 'Nom / objet', 'E-mail / expéditeur', 'Téléphone', 'Statut / catégorie', 'Date du mariage', 'Lieu', 'Montant / prix', 'Détails'];
const date = (value: Date | null | undefined) => value?.toISOString() ?? '';

export async function GET() {
  const { team } = await requireTeam();
  const [teamRow, profileRows, leadRows, mailRows, priceRows, quoteRows, blockedRows] = await Promise.all([
    db.select({ id: teams.id, name: teams.name, createdAt: teams.createdAt }).from(teams).where(eq(teams.id, team.id)).limit(1),
    db.select().from(businessProfiles).where(eq(businessProfiles.teamId, team.id)).limit(1),
    db.select().from(leads).where(eq(leads.teamId, team.id)).orderBy(asc(leads.createdAt)),
    db.select().from(mailItems).where(eq(mailItems.teamId, team.id)).orderBy(asc(mailItems.createdAt)),
    db.select().from(priceItems).where(eq(priceItems.teamId, team.id)).orderBy(asc(priceItems.name)),
    db.select().from(quotes).where(eq(quotes.teamId, team.id)).orderBy(asc(quotes.createdAt)),
    db.select().from(blockedDates).where(eq(blockedDates.teamId, team.id)).orderBy(asc(blockedDates.day)),
  ]);
  if (!teamRow[0]) return new NextResponse('Espace introuvable.', { status: 404 });
  const rows: unknown[][] = [
    ['Entreprise', team.id, date(teamRow[0].createdAt), teamRow[0].name, '', '', '', '', '', '', ''],
    ...profileRows.map((profile) => ['Profil', team.id, date(profile.updatedAt), profile.trade, profile.replyEmail, '', '', '', profile.city, '', [
      profile.serviceArea, profile.description, profile.offers, profile.pricing, profile.tone, profile.signature,
    ].filter(Boolean).join(' | ')]),
    ...leadRows.map((lead) => ['Demande', lead.id, date(lead.createdAt), lead.coupleName, lead.email, lead.phone, lead.status, lead.weddingDate, lead.location, lead.signedAmount, [
      lead.source, lead.guests ? `${lead.guests} invités` : '', lead.budget ? `Budget : ${lead.budget}` : '', lead.notes, lead.message,
    ].filter(Boolean).join(' | ')]),
    ...mailRows.map((mail) => ['E-mail trié', mail.id, date(mail.receivedAt ?? mail.createdAt), mail.subject, mail.sender, '', mail.category, '', '', '', [
      `Décision : ${mail.decidedBy}`, mail.reason, mail.labeled ? 'Libellé appliqué' : 'Sans libellé',
    ].filter(Boolean).join(' | ')]),
    ...priceRows.map((price) => ['Tarif', price.id, date(price.updatedAt), price.name, '', '', price.active ? 'Actif' : 'Inactif', '', '', price.priceCents / 100, [
      price.description, `Unité : ${price.unit}`, `TVA : ${formatVatRate(price.vatRate)}`,
    ].filter(Boolean).join(' | ')]),
    ...quoteRows.map((quote) => ['Devis', quote.id, date(quote.createdAt), `Demande #${quote.leadId}`, '', '', 'À relire', '', '', quote.totalCents / 100, [
      `Valable jusqu’au ${quote.validUntil}`, `Remise : ${quote.discountPercent} %`, JSON.stringify(quote.lines),
    ].join(' | ')]),
    ...blockedRows.map((blocked) => ['Date bloquée', blocked.id, blocked.day, blocked.note, '', '', '', blocked.day, '', '', '']),
  ];
  const csv = `\uFEFF${renderCsv(HEADERS, rows)}`;
  const filename = `aumatly-export-${new Date().toISOString().slice(0, 10)}.csv`;
  return new NextResponse(csv, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${filename}"`,
      'cache-control': 'private, no-store',
    },
  });
}
