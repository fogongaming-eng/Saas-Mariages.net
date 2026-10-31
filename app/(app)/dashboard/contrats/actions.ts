'use server';

import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db/drizzle';
import { leads, quotes } from '@/lib/db/schema';
import { requireTeam } from '@/lib/team';

export type ContractActionState = { error?: string; success?: string };

export async function createContractAction(_: ContractActionState, formData: FormData): Promise<ContractActionState> {
  const { team } = await requireTeam();
  const leadId = Number(formData.get('leadId'));
  const quoteId = Number(formData.get('quoteId'));
  if (!Number.isInteger(leadId) || leadId < 1) return { error: 'Demande invalide.' };
  if (!Number.isInteger(quoteId) || quoteId < 1) return { error: 'Devis invalide.' };

  const [lead] = await db.select().from(leads).where(and(eq(leads.id, leadId), eq(leads.teamId, team.id))).limit(1);
  const [quote] = await db.select().from(quotes).where(and(eq(quotes.id, quoteId), eq(quotes.teamId, team.id), eq(quotes.leadId, leadId))).limit(1);
  if (!lead || !quote) return { error: 'Devis ou demande introuvable.' };

  await db.update(leads).set({
    status: 'gagne',
    signedAmount: quote.totalCents,
    depositReceived: false,
  }).where(and(eq(leads.id, lead.id), eq(leads.teamId, team.id)));
  await db.update(quotes).set({ status: 'SIGNÉ' }).where(and(eq(quotes.id, quote.id), eq(quotes.teamId, team.id)));

  revalidatePath('/dashboard/contrats');
  revalidatePath('/dashboard');
  revalidatePath(`/dashboard/couples/${lead.id}`);
  return { success: 'Contrat associé au devis signé.' };
}
