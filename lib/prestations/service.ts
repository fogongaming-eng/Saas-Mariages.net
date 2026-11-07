import 'server-only';

import { and, asc, eq } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { priceItems, type PriceItem } from '@/lib/db/schema';
import { PriceSaveError, removePrice, savePrice } from '@/lib/google/price-sync';
import { PrestationInputSchema, type PrestationInput } from './schema';

export class PrestationError extends Error {}

/** La bibliothèque de l'espace : prestations actives, rangées par catégorie puis par nom. */
export async function listPrestations(teamId: number): Promise<PriceItem[]> {
  const rows = await db.select().from(priceItems).where(and(eq(priceItems.teamId, teamId), eq(priceItems.active, true)))
    .orderBy(asc(priceItems.category), asc(priceItems.name));
  return rows.sort((a, b) => (a.category ?? '￿').localeCompare(b.category ?? '￿', 'fr') || a.name.localeCompare(b.name, 'fr'));
}

export async function getPrestation(teamId: number, id: number): Promise<PriceItem | null> {
  const [row] = await db.select().from(priceItems).where(and(eq(priceItems.teamId, teamId), eq(priceItems.id, id))).limit(1);
  return row ?? null;
}

/**
 * Enregistre une prestation complète. Les champs de base (nom, description, prix, unité, TVA) passent aussi par l'onglet
 * Tarifs du tableur Aumatly quand il est relié ; le reste (catégorie, durée, formules, options, conditions, fichiers) vit
 * dans Aumatly. Renvoie son identifiant.
 */
export async function savePrestation(teamId: number, raw: PrestationInput, id?: number): Promise<number> {
  const parsed = PrestationInputSchema.safeParse(raw);
  if (!parsed.success) throw new PrestationError(parsed.error.issues[0]?.message ?? 'Vérifiez les informations de la prestation.');
  const value = parsed.data;
  if (id !== undefined) {
    const existing = await getPrestation(teamId, id);
    if (!existing || !existing.active) throw new PrestationError('Cette prestation n’existe plus dans votre bibliothèque.');
  }
  let savedId: number;
  try {
    savedId = await savePrice(teamId, { id, name: value.name, description: value.description, priceCents: value.priceCents, unit: value.unit, vatRate: value.vatRate });
  } catch (error) {
    if (error instanceof PriceSaveError) throw new PrestationError(error.message);
    throw error;
  }
  await db.update(priceItems).set({
    category: value.category, durationMinutes: value.durationMinutes, defaultQuantity: value.defaultQuantity,
    variants: value.variants, options: value.options, conditions: value.conditions, attachments: value.attachments, updatedAt: new Date(),
  }).where(and(eq(priceItems.id, savedId), eq(priceItems.teamId, teamId)));
  return savedId;
}

/** Dupliquer : une copie à ajuster (« … (copie) »), avec ses formules, options, conditions et fichiers. */
export async function duplicatePrestation(teamId: number, id: number): Promise<number> {
  const source = await getPrestation(teamId, id);
  if (!source || !source.active) throw new PrestationError('Cette prestation n’existe plus dans votre bibliothèque.');
  const names = new Set((await listPrestations(teamId)).map((item) => item.name.toLocaleLowerCase('fr-FR')));
  let name = `${source.name} (copie)`.slice(0, 160);
  for (let n = 2; names.has(name.toLocaleLowerCase('fr-FR')); n++) name = `${source.name} (copie ${n})`.slice(0, 160);
  const hours = source.durationMinutes ? Math.floor(source.durationMinutes / 60) : null;
  return savePrestation(teamId, {
    name, category: source.category ?? '', description: source.description ?? '', price: (source.priceCents / 100).toFixed(2), unit: source.unit,
    vatRate: source.vatRate, durationHours: hours === null ? '' : String(hours), durationMinutes: source.durationMinutes ? String(source.durationMinutes % 60) : '',
    defaultQuantity: source.defaultQuantity ? String(source.defaultQuantity) : '',
    variants: source.variants.map((extra) => ({ name: extra.name, price: (extra.priceCents / 100).toFixed(2) })),
    options: source.options.map((extra) => ({ name: extra.name, price: (extra.priceCents / 100).toFixed(2) })),
    conditions: source.conditions ?? '', attachments: source.attachments,
  });
}

/** Retirer : la prestation quitte la bibliothèque (et l'onglet Tarifs) ; les devis déjà faits la gardent. */
export async function removePrestation(teamId: number, id: number) {
  const existing = await getPrestation(teamId, id);
  if (!existing) throw new PrestationError('Cette prestation n’existe plus dans votre bibliothèque.');
  await removePrice(teamId, id);
}

/** Catégories déjà utilisées, pour les proposer à la saisie. */
export function categoriesOf(items: Pick<PriceItem, 'category'>[]): string[] {
  return [...new Set(items.flatMap((item) => (item.category?.trim() ? [item.category.trim()] : [])))].sort((a, b) => a.localeCompare(b, 'fr'));
}
