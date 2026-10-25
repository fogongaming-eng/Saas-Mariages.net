'use server';

import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db/drizzle';
import { priceItems } from '@/lib/db/schema';
import { googleAccessForTeam, GoogleConnectionError } from '@/lib/google/connection';
import { GoogleSheetsError, readPriceSheet } from '@/lib/google/spreadsheets';
import { requireTeam } from '@/lib/team';
import { PriceItemInputSchema } from '@/lib/quotes/calculation';

export type PriceActionState = { error?: string; success?: string };

export async function savePriceItemAction(_: PriceActionState, formData: FormData): Promise<PriceActionState> {
  const { team, role } = await requireTeam();
  if (role !== 'owner') return { error: 'Seul le propriétaire peut modifier le catalogue.' };
  const parsed = PriceItemInputSchema.safeParse({
    name: formData.get('name'),
    description: formData.get('description') ?? '',
    priceCents: formData.get('priceEuros'),
    unit: formData.get('unit'),
    vatRate: formData.get('vatRate'),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Vérifiez les informations de la prestation.' };
  const id = Number(formData.get('id'));
  if (Number.isInteger(id) && id > 0) {
    const [updated] = await db.update(priceItems).set({ ...parsed.data, updatedAt: new Date() })
      .where(and(eq(priceItems.id, id), eq(priceItems.teamId, team.id))).returning({ id: priceItems.id });
    if (!updated) return { error: 'Cette prestation n’existe pas dans votre catalogue.' };
  } else {
    await db.insert(priceItems).values({ ...parsed.data, teamId: team.id });
  }
  revalidatePath('/dashboard/tarifs');
  return { success: 'Tarif enregistré.' };
}

export async function deletePriceItemAction(formData: FormData) {
  const { team, role } = await requireTeam();
  if (role !== 'owner') return;
  await db.update(priceItems).set({ active: false, updatedAt: new Date() })
    .where(and(eq(priceItems.id, Number(formData.get('id'))), eq(priceItems.teamId, team.id)));
  revalidatePath('/dashboard/tarifs');
}

export async function importPriceSheetAction(): Promise<PriceActionState> {
  const { team, role } = await requireTeam();
  if (role !== 'owner') return { error: 'Seul le propriétaire peut importer les tarifs.' };
  try {
    const { accessToken, config } = await googleAccessForTeam(team.id, 'sheets');
    if (!config.spreadsheetId) return { error: 'Le tableur Google associé est introuvable.' };
    const sheetItems = await readPriceSheet(accessToken, config.spreadsheetId);
    if (!sheetItems.length) return { error: 'Aucun tarif dans l’onglet « Tarifs ». Ajoutez des lignes puis réessayez.' };
    const existing = await db.select().from(priceItems).where(eq(priceItems.teamId, team.id));
    const byName = new Map(existing.map((item) => [item.name.trim().toLocaleLowerCase('fr-FR'), item]));
    for (const item of sheetItems) {
      const prior = byName.get(item.name.trim().toLocaleLowerCase('fr-FR'));
      if (prior) {
        await db.update(priceItems).set({
          name: item.name, description: item.description || null, priceCents: item.priceCents,
          unit: item.unit, vatRate: item.vatRate, active: true, updatedAt: new Date(),
        }).where(and(eq(priceItems.id, prior.id), eq(priceItems.teamId, team.id)));
      } else {
        const [created] = await db.insert(priceItems).values({
          teamId: team.id, name: item.name, description: item.description || null,
          priceCents: item.priceCents, unit: item.unit, vatRate: item.vatRate,
        }).returning();
        if (created) byName.set(item.name.trim().toLocaleLowerCase('fr-FR'), created);
      }
    }
    revalidatePath('/dashboard/tarifs');
    return { success: `${sheetItems.length} tarif(s) importé(s) depuis Google Sheets.` };
  } catch (error) {
    if (error instanceof GoogleConnectionError || error instanceof GoogleSheetsError) return { error: error.message };
    console.error('Import des tarifs Google Sheets', error instanceof Error ? error.message : 'erreur inattendue');
    return { error: 'L’import Google Sheets a échoué. Réessayez ou contactez le support.' };
  }
}
