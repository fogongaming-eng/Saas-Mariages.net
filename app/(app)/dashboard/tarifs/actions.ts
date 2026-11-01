'use server';

import { revalidatePath } from 'next/cache';
import { GoogleConnectionError } from '@/lib/google/connection';
import { PriceSaveError, removePrice, savePrice } from '@/lib/google/price-sync';
import { GoogleSheetsError } from '@/lib/google/spreadsheets';
import { requireTeam } from '@/lib/team';
import { PriceItemInputSchema } from '@/lib/quotes/calculation';

export type PriceActionState = { error?: string; success?: string };

const failure = (error: unknown, fallback: string): PriceActionState => {
  if (error instanceof PriceSaveError || error instanceof GoogleConnectionError || error instanceof GoogleSheetsError) return { error: error.message };
  console.error('Tarifs', error instanceof Error ? error.message : 'erreur inattendue');
  return { error: fallback };
};

/** Enregistre une prestation : dans l'onglet Tarifs du tableur Google (s'il est relié), puis dans le catalogue. */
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
  try {
    await savePrice(team.id, { ...parsed.data, description: parsed.data.description || null, id: Number.isInteger(id) && id > 0 ? id : undefined });
  } catch (error) {
    return failure(error, 'La prestation n’a pas pu être enregistrée. Réessayez dans un instant.');
  }
  revalidatePath('/dashboard/tarifs');
  return { success: 'Tarif enregistré.' };
}

/** Retire une prestation du catalogue et sa ligne de l'onglet Tarifs. */
export async function removePriceItemAction(_: PriceActionState, formData: FormData): Promise<PriceActionState> {
  const { team, role } = await requireTeam();
  if (role !== 'owner') return { error: 'Seul le propriétaire peut modifier le catalogue.' };
  const id = Number(formData.get('id'));
  if (!Number.isInteger(id) || id <= 0) return { error: 'Prestation introuvable.' };
  try {
    await removePrice(team.id, id);
  } catch (error) {
    return failure(error, 'La prestation n’a pas pu être retirée. Réessayez dans un instant.');
  }
  revalidatePath('/dashboard/tarifs');
  return { success: 'Prestation retirée.' };
}
