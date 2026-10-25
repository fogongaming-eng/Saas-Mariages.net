'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getLeadForTeam } from '@/lib/leads/service';
import { createCalendarEvent, createLeadCalendarEvent, deleteCalendarEvent, GoogleCalendarError, updateCalendarEvent } from '@/lib/calendar/google';
import { GoogleConnectionError } from '@/lib/google/connection';
import { requireTeam } from '@/lib/team';

export type CalendarActionState = { error?: string; success?: string; url?: string };

const googleEventSchema = z.object({
  destinationId: z.coerce.number().int().positive(),
  summary: z.string().trim().min(1, 'Indiquez un titre.').max(200),
  day: z.iso.date('Date invalide.'),
  location: z.string().trim().max(200).optional().default(''),
});

export async function createGoogleCalendarEventAction(_: CalendarActionState, formData: FormData): Promise<CalendarActionState> {
  const { team } = await requireTeam();
  const parsed = googleEventSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Événement invalide.' };
  const requestKey = z.string().uuid().safeParse(formData.get('requestKey'));
  if (!requestKey.success) return { error: 'Clé de création invalide. Actualisez l’agenda et réessayez.' };
  try {
    const result = await createCalendarEvent(team.id, parsed.data.destinationId, requestKey.data, {
      summary: parsed.data.summary,
      day: parsed.data.day,
      ...(parsed.data.location ? { location: parsed.data.location } : {}),
    });
    revalidatePath('/dashboard/agenda');
    return { success: 'Événement créé dans Google Agenda.', url: typeof result === 'object' && result && 'htmlLink' in result ? String(result.htmlLink) : undefined };
  } catch (error) {
    if (error instanceof GoogleCalendarError || error instanceof GoogleConnectionError) return { error: error.message };
    console.error('Création d’événement Google Agenda', error instanceof Error ? error.message : 'erreur inattendue');
    return { error: 'Google Agenda n’a pas confirmé la création. Réessayez.' };
  }
}

export async function updateGoogleCalendarEventAction(_: CalendarActionState, formData: FormData): Promise<CalendarActionState> {
  const { team } = await requireTeam();
  const parsed = googleEventSchema.safeParse(Object.fromEntries(formData));
  const eventId = String(formData.get('eventId') ?? '');
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Événement invalide.' };
  if (!/^[a-zA-Z0-9_-]{1,1024}$/.test(eventId)) return { error: 'Événement Google invalide.' };
  try {
    await updateCalendarEvent(team.id, parsed.data.destinationId, eventId, {
      summary: parsed.data.summary,
      day: parsed.data.day,
      ...(parsed.data.location ? { location: parsed.data.location } : {}),
    });
    revalidatePath('/dashboard/agenda');
    return { success: 'Événement mis à jour dans Google Agenda.' };
  } catch (error) {
    if (error instanceof GoogleCalendarError || error instanceof GoogleConnectionError) return { error: error.message };
    console.error('Modification d’événement Google Agenda', error instanceof Error ? error.message : 'erreur inattendue');
    return { error: 'Google Agenda n’a pas confirmé la modification. Réessayez.' };
  }
}

export async function deleteGoogleCalendarEventAction(_: CalendarActionState, formData: FormData): Promise<CalendarActionState> {
  const { team } = await requireTeam();
  const destinationId = Number(formData.get('destinationId'));
  const eventId = String(formData.get('eventId') ?? '');
  if (!Number.isInteger(destinationId) || destinationId < 1 || !/^[a-zA-Z0-9_-]{1,1024}$/.test(eventId)) {
    return { error: 'Événement Google invalide.' };
  }
  try {
    await deleteCalendarEvent(team.id, destinationId, eventId);
    revalidatePath('/dashboard/agenda');
    return { success: 'Événement supprimé de Google Agenda.' };
  } catch (error) {
    if (error instanceof GoogleCalendarError || error instanceof GoogleConnectionError) return { error: error.message };
    console.error('Suppression d’événement Google Agenda', error instanceof Error ? error.message : 'erreur inattendue');
    return { error: 'Google Agenda n’a pas confirmé la suppression. Réessayez.' };
  }
}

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
