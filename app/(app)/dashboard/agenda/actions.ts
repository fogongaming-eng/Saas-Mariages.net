'use server';

import { revalidatePath } from 'next/cache';
import { getLeadForTeam } from '@/lib/leads/service';
import { createLeadCalendarEvent, GoogleCalendarError } from '@/lib/calendar/google';
import { GoogleConnectionError } from '@/lib/google/connection';
import { requireTeam } from '@/lib/team';

export type CalendarActionState = { error?: string; success?: string; url?: string };

export async function addLeadToCalendarAction(_: CalendarActionState, formData: FormData): Promise<CalendarActionState> {
  const { team } = await requireTeam();
  const leadId = Number(formData.get('leadId'));
  if (!Number.isInteger(leadId) || leadId < 1) return { error: 'Demande invalide.' };
  const lead = await getLeadForTeam(team.id, leadId);
  if (!lead) return { error: 'Demande introuvable dans cet espace.' };
  try {
    const result = await createLeadCalendarEvent(team.id, lead, process.env.BASE_URL || 'http://localhost:3000');
    revalidatePath(`/dashboard/demandes/${lead.id}`);
    revalidatePath('/dashboard/agenda');
    return { success: 'Événement ajouté à Google Agenda, sans invité ni e-mail envoyé.', ...(result.htmlLink ? { url: result.htmlLink } : {}) };
  } catch (error) {
    if (error instanceof GoogleCalendarError || error instanceof GoogleConnectionError) return { error: error.message };
    console.error('Création d’événement Google Agenda', error instanceof Error ? error.message : 'erreur inattendue');
    return { error: 'Impossible de créer l’événement Google Agenda. Réessayez ou contactez le support.' };
  }
}
