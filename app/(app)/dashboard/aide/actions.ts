'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { answerQuestion, type AssistantAnswer } from '@/lib/support/assistant';
import { SupportError, closeAsUser, createTicket, replyAsUser } from '@/lib/support/service';
import { requireTeam } from '@/lib/team';

export type SupportState = { error?: string; success?: string; at?: number };

/** L'assistant d'aide : articles les plus proches, et une réponse rédigée à partir d'eux quand l'IA est configurée. */
export async function askAssistantAction(question: string): Promise<AssistantAnswer> {
  const { team } = await requireTeam();
  return answerQuestion(team.id, String(question ?? ''));
}

/** « Écrire à l'équipe » : une demande d'assistance, suivie ici jusqu'à sa résolution. */
export async function createTicketAction(_: SupportState, formData: FormData): Promise<SupportState> {
  const { team, user } = await requireTeam();
  let id: number;
  try {
    const ticket = await createTicket({ teamId: team.id, userId: user.id }, {
      subject: String(formData.get('subject') ?? ''),
      message: String(formData.get('message') ?? ''),
      topic: (String(formData.get('topic') ?? 'autre') || 'autre') as never,
      page: String(formData.get('page') ?? '') || undefined,
      assistant: String(formData.get('assistant') ?? '') || undefined,
    });
    id = ticket.id;
  } catch (error) {
    if (error instanceof SupportError) return { error: error.message };
    console.error('Assistance', error instanceof Error ? error.message : 'erreur inattendue');
    return { error: 'La demande n’a pas pu être envoyée. Réessayez dans un instant.' };
  }
  revalidatePath('/dashboard/aide');
  redirect(`/dashboard/aide/demandes/${id}`);
}

export async function replyTicketAction(_: SupportState, formData: FormData): Promise<SupportState> {
  const { team, user } = await requireTeam();
  const ticketId = Number(formData.get('ticketId'));
  if (!Number.isInteger(ticketId) || ticketId <= 0) return { error: 'Demande introuvable.' };
  try {
    await replyAsUser({ teamId: team.id, userId: user.id }, ticketId, String(formData.get('message') ?? ''));
  } catch (error) {
    if (error instanceof SupportError) return { error: error.message };
    return { error: 'Le message n’a pas pu être envoyé. Réessayez dans un instant.' };
  }
  revalidatePath(`/dashboard/aide/demandes/${ticketId}`);
  revalidatePath('/dashboard/aide');
  return { success: 'Message envoyé à l’équipe Aumatly.', at: Date.now() };
}

export async function closeTicketAction(ticketId: number): Promise<SupportState> {
  const { team } = await requireTeam();
  try {
    await closeAsUser(team.id, ticketId);
  } catch (error) {
    if (error instanceof SupportError) return { error: error.message };
    return { error: 'La demande n’a pas pu être fermée. Réessayez dans un instant.' };
  }
  revalidatePath(`/dashboard/aide/demandes/${ticketId}`);
  revalidatePath('/dashboard/aide');
  return { success: 'Demande marquée comme résolue.', at: Date.now() };
}
