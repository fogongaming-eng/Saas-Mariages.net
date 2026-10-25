'use server';

import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { z } from '@/lib/zod';
import { db } from '@/lib/db/drizzle';
import { businessProfiles, documentTemplates, priceItems } from '@/lib/db/schema';
import { requireTeam } from '@/lib/team';
import { getLeadForTeam } from '@/lib/leads/service';
import { DocxError } from '@/lib/quotes/docx';
import { parseEuros } from '@/lib/quotes/money';
import { createQuote, listPriceItems, priceItemSchema, quoteInputSchema, saveTemplate, suggestLines } from '@/lib/quotes/service';

export type DevisState = { error?: string; success?: string };

const PROFILE = '/dashboard/profil';

async function owner() {
  const context = await requireTeam();
  return context.role === 'owner' ? context : null;
}

// ── Catalogue ──────────────────────────────────────────────────────────────────────────────

export async function savePriceItemAction(_: DevisState, formData: FormData): Promise<DevisState> {
  const context = await owner();
  if (!context) return { error: 'Seul un propriétaire de l’espace peut modifier les tarifs.' };
  const priceCents = parseEuros(String(formData.get('price') ?? ''));
  if (priceCents === null) return { error: 'Prix invalide : écrivez par exemple 1600 ou 1 600,50.' };
  const vat = Number(String(formData.get('vat') ?? '20').replace(',', '.'));
  const parsed = priceItemSchema.safeParse({
    name: formData.get('name'), description: formData.get('description') ?? undefined,
    unit: formData.get('unit'), priceCents, vatRate: Math.round(vat * 100),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const id = Number(formData.get('id'));
  if (Number.isInteger(id) && id > 0) {
    await db.update(priceItems).set(parsed.data).where(and(eq(priceItems.id, id), eq(priceItems.teamId, context.team.id)));
  } else {
    const count = (await listPriceItems(context.team.id)).length;
    if (count >= 200) return { error: '200 prestations au maximum.' };
    await db.insert(priceItems).values({ ...parsed.data, teamId: context.team.id, position: count });
  }
  revalidatePath(PROFILE);
  return { success: 'Prestation enregistrée.' };
}

export async function deletePriceItemAction(formData: FormData) {
  const context = await owner();
  const id = Number(formData.get('id'));
  if (context && Number.isInteger(id)) await db.delete(priceItems).where(and(eq(priceItems.id, id), eq(priceItems.teamId, context.team.id)));
  revalidatePath(PROFILE);
}

// ── Modèle Word et réglages ────────────────────────────────────────────────────────────────

export async function uploadTemplateAction(_: DevisState, formData: FormData): Promise<DevisState> {
  const context = await owner();
  if (!context) return { error: 'Seul un propriétaire de l’espace peut changer le modèle.' };
  const file = formData.get('file');
  if (!(file instanceof File) || file.size === 0) return { error: 'Choisissez votre modèle Word (.docx).' };
  if (file.size > 3_000_000) return { error: 'Modèle trop volumineux (3 Mo maximum) : dans Word, compressez les images (Fichier → Compresser les images), puis réessayez.' };
  try {
    const saved = await saveTemplate(context.team.id, file.name, Buffer.from(await file.arrayBuffer()));
    revalidatePath(PROFILE);
    return { success: `Modèle « ${saved.name} » enregistré : ${saved.fields.length} balise${saved.fields.length > 1 ? 's' : ''} reconnue${saved.fields.length > 1 ? 's' : ''}.` };
  } catch (error) {
    return { error: error instanceof DocxError ? error.message : 'Le modèle n’a pas pu être lu.' };
  }
}

export async function deleteTemplateAction() {
  const context = await owner();
  if (context) await db.delete(documentTemplates).where(eq(documentTemplates.teamId, context.team.id));
  revalidatePath(PROFILE);
}

const settingsSchema = z.object({
  quoteValidityDays: z.coerce.number().int().min(1, 'Validité : au moins 1 jour.').max(365),
  quoteDepositPercent: z.coerce.number().int().min(0).max(100, 'Acompte : 100 % maximum.'),
  quotePrefix: z.string().trim().regex(/^[A-Za-z0-9]{1,8}$/, 'Préfixe : 1 à 8 lettres ou chiffres.'),
  quoteMentions: z.string().trim().max(2000).optional().transform((value) => value || null),
});

export async function saveQuoteSettingsAction(_: DevisState, formData: FormData): Promise<DevisState> {
  const context = await owner();
  if (!context) return { error: 'Seul un propriétaire de l’espace peut modifier ces réglages.' };
  const parsed = settingsSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  await db.insert(businessProfiles).values({ teamId: context.team.id, ...parsed.data })
    .onConflictDoUpdate({ target: businessProfiles.teamId, set: { ...parsed.data, updatedAt: new Date() } });
  revalidatePath(PROFILE);
  return { success: 'Réglages des devis enregistrés.' };
}

// ── Devis d'une demande ────────────────────────────────────────────────────────────────────

/** Prestations proposées (par l'IA si elle est configurée), avec les prix du catalogue. */
export async function suggestQuoteAction(leadId: number) {
  const { team } = await requireTeam();
  const lead = await getLeadForTeam(team.id, leadId);
  if (!lead) return { lines: [] };
  const [items, profile] = await Promise.all([
    listPriceItems(team.id),
    db.select().from(businessProfiles).where(eq(businessProfiles.teamId, team.id)).limit(1),
  ]);
  const picks = await suggestLines(lead, items, profile[0] ?? null);
  const byId = new Map(items.map((item) => [item.id, item]));
  return {
    lines: picks.map((pick) => {
      const item = byId.get(pick.itemId)!;
      return { itemId: item.id, name: item.name, description: item.description, unit: item.unit, quantity: pick.quantity, unitPriceCents: item.priceCents, vatRate: item.vatRate };
    }),
  };
}

export async function createQuoteAction(_: DevisState & { quoteId?: number }, formData: FormData): Promise<DevisState & { quoteId?: number }> {
  const { team } = await requireTeam();
  const lead = await getLeadForTeam(team.id, Number(formData.get('leadId')));
  if (!lead) return { error: 'Demande introuvable.' };
  let payload: unknown;
  try { payload = JSON.parse(String(formData.get('payload') ?? '{}')); } catch { return { error: 'Devis illisible, réessayez.' }; }
  const parsed = quoteInputSchema.safeParse(payload);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  try {
    const quote = await createQuote(team, lead, parsed.data);
    revalidatePath(`/dashboard/demandes/${lead.id}`);
    return { success: `Devis ${quote.number} prêt : vérifiez-le, puis joignez-le à votre réponse.`, quoteId: quote.id };
  } catch (error) {
    return { error: error instanceof DocxError ? error.message : 'Le devis n’a pas pu être généré.' };
  }
}
