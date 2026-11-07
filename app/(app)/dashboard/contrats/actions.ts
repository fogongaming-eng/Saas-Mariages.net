'use server';

import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db/drizzle';
import { leads, quotes } from '@/lib/db/schema';
import { updateLeadStatus } from '@/lib/leads/service';
import { requireTeam } from '@/lib/team';

export type ContractActionState = { error?: string; success?: string };

function refresh(leadId: number) {
  revalidatePath('/dashboard/contrats');
  revalidatePath('/dashboard');
  revalidatePath('/dashboard/rapports');
  revalidatePath(`/dashboard/demandes/${leadId}`);
  revalidatePath(`/dashboard/clients/${leadId}`);
}

/** Le client a signé ce devis : la demande passe « signée » (relances arrêtées) avec le montant du devis. */
export async function createContractAction(_: ContractActionState, formData: FormData): Promise<ContractActionState> {
  const { team, user } = await requireTeam();
  const leadId = Number(formData.get('leadId'));
  const quoteId = Number(formData.get('quoteId'));
  if (!Number.isInteger(leadId) || leadId < 1) return { error: 'Demande invalide.' };
  if (!Number.isInteger(quoteId) || quoteId < 1) return { error: 'Devis invalide.' };

  const [lead] = await db.select().from(leads).where(and(eq(leads.id, leadId), eq(leads.teamId, team.id))).limit(1);
  const [quote] = await db.select().from(quotes).where(and(eq(quotes.id, quoteId), eq(quotes.teamId, team.id), eq(quotes.leadId, leadId))).limit(1);
  if (!lead || !quote) return { error: 'Ce devis n’appartient pas à cette demande.' };

  // Montant signé en euros (comme la saisie « Montant signé (€) »), le devis étant en centimes.
  await updateLeadStatus(team, lead, 'gagne', Math.round(quote.totalCents / 100), user.id);
  await db.update(quotes).set({ status: 'SIGNÉ' }).where(and(eq(quotes.id, quote.id), eq(quotes.teamId, team.id)));
  refresh(lead.id);
  revalidatePath('/dashboard/agenda', 'layout');
  return { success: 'Devis signé : la demande est passée « signée » et les relances sont arrêtées. Aumatly propose de préparer ses tâches dans Agenda › Tâches.' };
}

/** Acompte reçu ou non : saisi par le prestataire, jamais déduit. */
export async function setDepositReceivedAction(formData: FormData) {
  const { team } = await requireTeam();
  const leadId = Number(formData.get('leadId'));
  if (!Number.isInteger(leadId) || leadId < 1) return;
  const received = formData.get('received') === '1';
  await db.update(leads).set({ depositReceived: received }).where(and(eq(leads.id, leadId), eq(leads.teamId, team.id)));
  refresh(leadId);
}
