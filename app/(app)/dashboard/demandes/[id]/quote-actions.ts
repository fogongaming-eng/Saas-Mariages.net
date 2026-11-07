'use server';

import { revalidatePath } from 'next/cache';
import { QuoteLineInputSchema, QuoteOptionsSchema } from '@/lib/quotes/calculation';
import { createQuote, QuoteError } from '@/lib/quotes/service';
import { requireTeam } from '@/lib/team';

export type QuoteActionState = { error?: string; success?: string; quoteId?: number; warning?: string };

export async function createQuoteAction(_: QuoteActionState, formData: FormData): Promise<QuoteActionState> {
  const { team, user } = await requireTeam();
  const leadId = Number(formData.get('leadId'));
  if (!Number.isInteger(leadId) || leadId < 1) return { error: 'Demande invalide.' };
  const items = formData.getAll('itemId').map((raw) => {
    const priceItemId = Number(raw);
    return QuoteLineInputSchema.safeParse({
      priceItemId,
      quantity: formData.get(`quantity-${priceItemId}`),
      variant: formData.get(`variant-${priceItemId}`) || null,
      options: formData.getAll(`option-${priceItemId}`).map(String),
    });
  });
  const invalid = items.find((item) => !item.success);
  if (invalid && !invalid.success) return { error: invalid.error.issues[0]?.message ?? 'Vérifiez les prestations sélectionnées.' };
  const options = QuoteOptionsSchema.safeParse({
    discountPercent: formData.get('discountPercent') ?? 0,
    validityDays: formData.get('validityDays') ?? 30,
  });
  if (!options.success) return { error: options.error.issues[0]?.message ?? 'Vérifiez la remise et la durée de validité.' };
  try {
    const result = await createQuote({
      teamId: team.id,
      leadId,
      userId: user.id,
      items: items.flatMap((item) => item.success ? [item.data] : []),
      ...options.data,
    });
    revalidatePath(`/dashboard/demandes/${leadId}`);
    revalidatePath('/dashboard/demandes');
    revalidatePath('/dashboard');
    return {
      success: 'Devis prêt à relire. Aucun envoi n’a été effectué.',
      quoteId: result.quote.id,
      ...(result.sheetWarning ? { warning: result.sheetWarning } : {}),
    };
  } catch (error) {
    if (error instanceof QuoteError) return { error: error.message };
    console.error('Création du devis', error instanceof Error ? error.message : 'erreur inattendue');
    return { error: 'Le devis n’a pas pu être créé. Réessayez ou contactez le support.' };
  }
}
