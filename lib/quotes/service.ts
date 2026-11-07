import 'server-only';

import { and, eq, inArray } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { businessProfiles, leads, priceItems, quotes, teams, type QuoteLine } from '@/lib/db/schema';
import { updateLeadStatus } from '@/lib/leads/service';
import { appendQuoteToSheet } from '@/lib/google/spreadsheets';
import { googleAccessForTeam, GoogleConnectionError } from '@/lib/google/connection';
import { pullPrices } from '@/lib/google/price-sync';
import { calculateQuote } from './calculation';

export class QuoteError extends Error {}

export async function createQuote(args: {
  teamId: number;
  leadId: number;
  userId: number;
  items: { priceItemId: number; quantity: number; variant?: string | null; options?: string[] }[];
  discountPercent: number;
  validityDays: number;
}) {
  if (args.items.length === 0) throw new QuoteError('Sélectionnez au moins une prestation.');
  if (new Set(args.items.map((item) => item.priceItemId)).size !== args.items.length) {
    throw new QuoteError('Une prestation ne peut apparaître qu’une fois dans le devis.');
  }
  const [lead] = await db.select().from(leads)
    .where(and(eq(leads.id, args.leadId), eq(leads.teamId, args.teamId))).limit(1);
  if (!lead) throw new QuoteError('Demande introuvable dans cet espace.');
  const requestedIds = args.items.map((item) => item.priceItemId);
  // Les prix viennent de l'onglet Tarifs quand il est relié : relu juste avant (au plus une fois par minute, 4 s au plus).
  await Promise.race([pullPrices(args.teamId, { maxAgeMs: 60_000 }), new Promise((resolve) => setTimeout(resolve, 4000))]);
  const catalog = await db.select().from(priceItems).where(and(
    eq(priceItems.teamId, args.teamId),
    eq(priceItems.active, true),
    inArray(priceItems.id, requestedIds),
  ));
  if (catalog.length !== requestedIds.length) throw new QuoteError('Une prestation sélectionnée n’existe plus dans votre catalogue.');

  // Chaque prix vient de la bibliothèque : prix de base ou formule choisie, puis les options ajoutées, à la même quantité.
  const lines: QuoteLine[] = args.items.flatMap((item) => {
    if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 1000) {
      throw new QuoteError('Chaque quantité doit être comprise entre 1 et 1 000.');
    }
    const product = catalog.find((entry) => entry.id === item.priceItemId)!;
    const variant = item.variant ? product.variants.find((entry) => entry.name === item.variant) : undefined;
    if (item.variant && !variant) throw new QuoteError(`La formule « ${item.variant} » n’existe plus pour « ${product.name} ».`);
    const main: QuoteLine = {
      priceItemId: product.id,
      name: variant ? `${product.name} — ${variant.name}` : product.name,
      unit: product.unit,
      quantity: item.quantity,
      unitPriceCents: variant ? variant.priceCents : product.priceCents,
      vatRate: product.vatRate,
    };
    const extras = [...new Set(item.options ?? [])].map((name): QuoteLine => {
      const option = product.options.find((entry) => entry.name === name);
      if (!option) throw new QuoteError(`L’option « ${name} » n’existe plus pour « ${product.name} ».`);
      return { priceItemId: product.id, name: `${product.name} — option : ${option.name}`, unit: product.unit, quantity: item.quantity, unitPriceCents: option.priceCents, vatRate: product.vatRate };
    });
    return [main, ...extras];
  });
  const totals = calculateQuote(lines, args.discountPercent);
  const validUntil = new Date();
  validUntil.setUTCDate(validUntil.getUTCDate() + args.validityDays);
  const validUntilDay = validUntil.toISOString().slice(0, 10);
  const [quote] = await db.insert(quotes).values({
    teamId: args.teamId,
    leadId: lead.id,
    lines,
    ...totals,
    discountPercent: args.discountPercent,
    validUntil: validUntilDay,
  }).returning();
  if (!quote) throw new QuoteError('Le devis n’a pas pu être enregistré.');

  const [team] = await db.select().from(teams).where(eq(teams.id, args.teamId)).limit(1);
  if (!team) throw new QuoteError('Entreprise introuvable.');
  await updateLeadStatus(team, lead, 'devis', null, args.userId);

  let sheetWarning: string | null = null;
  try {
    const { accessToken, config } = await googleAccessForTeam(args.teamId, 'sheets');
    if (!config.spreadsheetId) throw new GoogleConnectionError('Le tableur Google lié est introuvable.');
    await appendQuoteToSheet(accessToken, config.spreadsheetId, [
      `DEV-${team.id}-${quote.id}`,
      quote.createdAt.toISOString(),
      lead.coupleName,
      lead.weddingDate ?? '',
      (quote.totalCents / 100).toFixed(2),
      quote.validUntil,
    ]);
  } catch (error) {
    sheetWarning = error instanceof Error ? error.message : 'Le devis est prêt, mais sa copie dans Google Sheets a échoué.';
  }

  const [profile] = await db.select().from(businessProfiles).where(eq(businessProfiles.teamId, args.teamId)).limit(1);
  return { quote, lead, team, profile: profile ?? null, sheetWarning };
}
