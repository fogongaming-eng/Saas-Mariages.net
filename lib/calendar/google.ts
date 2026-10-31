import 'server-only';

import { createHash } from 'node:crypto';
import { and, eq, gte, lte } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { blockedDates, leads, type Lead } from '@/lib/db/schema';
import { googleAccessForDestination, googleAccessForTeam } from '@/lib/google/connection';
import { z } from 'zod';

const CalendarEventSchema = z.object({
  id: z.string().min(1),
  summary: z.string().optional(),
  location: z.string().optional(),
  htmlLink: z.string().url().optional(),
  start: z.object({ date: z.string().optional(), dateTime: z.string().optional() }).optional(),
  end: z.object({ date: z.string().optional(), dateTime: z.string().optional() }).optional(),
});
const CalendarEventsSchema = z.object({
  items: z.array(CalendarEventSchema).default([]),
  nextPageToken: z.string().optional(),
});
type CalendarEvent = z.infer<typeof CalendarEventSchema>;

export class GoogleCalendarError extends Error {
  constructor(message: string, public readonly status?: number) { super(message); }
}

async function calendarRequest(token: string, calendarId: string, path: string, init?: RequestInit): Promise<unknown> {
  const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events${path}`;
  const response = await fetch(url, {
    ...init,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...(init?.headers ?? {}) },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new GoogleCalendarError(`Google Agenda a répondu ${response.status}.`, response.status);
  if (response.status === 204) return null;
  try {
    return await response.json() as unknown;
  } catch {
    throw new GoogleCalendarError('Google Agenda a renvoyé une réponse invalide.');
  }
}

export async function calendarMonth(teamId: number, start: Date, end: Date, destinationId?: number) {
  const { accessToken, config } = destinationId
    ? await googleAccessForDestination(teamId, destinationId, 'calendar')
    : await googleAccessForTeam(teamId, 'calendar');
  const params = new URLSearchParams({
    timeMin: start.toISOString(),
    timeMax: end.toISOString(),
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '250',
  });
  const calendarId = config.calendarId || 'primary';
  const events: CalendarEvent[] = [];
  for (let page = 0; page < 10; page++) {
    const result = CalendarEventsSchema.safeParse(await calendarRequest(accessToken, calendarId, `?${params}`));
    if (!result.success) throw new GoogleCalendarError('Google Agenda a renvoyé une liste d’événements invalide.');
    events.push(...result.data.items);
    if (!result.data.nextPageToken) break;
    if (page === 9) throw new GoogleCalendarError('Google Agenda contient plus de 2 500 événements pour cette période.');
    params.set('pageToken', result.data.nextPageToken);
  }
  return events.map((event) => ({
    id: event.id,
    summary: event.summary?.slice(0, 200) || 'Événement sans titre',
    location: event.location?.slice(0, 200) ?? null,
    htmlLink: event.htmlLink ?? null,
    day: event.start?.date ?? event.start?.dateTime?.slice(0, 10) ?? null,
    allDay: Boolean(event.start?.date),
    // Heure locale de l'événement telle que Google l'écrit (fuseau du calendrier), sans conversion.
    startTime: event.start?.dateTime?.slice(11, 16) ?? null,
    endTime: event.end?.dateTime && event.end.dateTime.slice(0, 10) === event.start?.dateTime?.slice(0, 10)
      ? event.end.dateTime.slice(11, 16)
      : null,
  })).filter((event) => event.day);
}

/** Fuseau des créneaux créés depuis Aumatly : celui des prestataires (France). */
export const AGENDA_TIME_ZONE = 'Europe/Paris';

type EventInput = { summary: string; day: string; location?: string; description?: string; startTime?: string | null; endTime?: string | null };

function eventTimes(event: EventInput) {
  if (event.startTime && event.endTime) {
    return {
      start: { dateTime: `${event.day}T${event.startTime}:00`, timeZone: AGENDA_TIME_ZONE },
      end: { dateTime: `${event.day}T${event.endTime}:00`, timeZone: AGENDA_TIME_ZONE },
    };
  }
  const [year, month, day] = event.day.split('-').map(Number);
  const nextDay = new Date(Date.UTC(year!, month! - 1, day! + 1)).toISOString().slice(0, 10);
  return { start: { date: event.day }, end: { date: nextDay } };
}

export async function createCalendarEvent(
  teamId: number,
  destinationId: number,
  requestKey: string,
  event: EventInput,
) {
  const { accessToken, config } = await googleAccessForDestination(teamId, destinationId, 'calendar');
  const id = `aumatl${createHash('sha256').update(`${teamId}:${destinationId}:${requestKey}`).digest('hex').slice(0, 48)}`;
  const body = {
    id,
    summary: event.summary,
    ...(event.location ? { location: event.location } : {}),
    ...(event.description ? { description: event.description } : {}),
    ...eventTimes(event),
  };
  try {
    return await calendarRequest(accessToken, config.calendarId || 'primary', '', { method: 'POST', body: JSON.stringify(body) });
  } catch (error) {
    if (!(error instanceof GoogleCalendarError) || error.status !== 409) throw error;
    return calendarRequest(accessToken, config.calendarId || 'primary', `/${id}`, { method: 'PUT', body: JSON.stringify(body) });
  }
}

export async function updateCalendarEvent(
  teamId: number,
  destinationId: number,
  eventId: string,
  event: EventInput,
) {
  const { accessToken, config } = await googleAccessForDestination(teamId, destinationId, 'calendar');
  // PATCH : les invités, la description et les autres champs posés dans Google sont conservés.
  return calendarRequest(accessToken, config.calendarId || 'primary', `/${encodeURIComponent(eventId)}`, {
    method: 'PATCH',
    body: JSON.stringify({
      summary: event.summary,
      ...(event.location ? { location: event.location } : {}),
      ...eventTimes(event),
    }),
  });
}

export async function deleteCalendarEvent(teamId: number, destinationId: number, eventId: string) {
  const { accessToken, config } = await googleAccessForDestination(teamId, destinationId, 'calendar');
  await calendarRequest(accessToken, config.calendarId || 'primary', `/${encodeURIComponent(eventId)}`, { method: 'DELETE' });
}

export async function createLeadCalendarEvent(teamId: number, lead: Lead, appUrl: string) {
  if (!lead.weddingDate) throw new GoogleCalendarError('Ajoutez d’abord la date du mariage à la demande.');
  const { accessToken, config } = await googleAccessForTeam(teamId, 'calendar');
  const eventId = `aumatl${createHash('sha256').update(`${teamId}:${lead.id}`).digest('hex').slice(0, 48)}`;
  const [year, month, day] = lead.weddingDate.split('-').map(Number);
  const nextDay = new Date(Date.UTC(year!, month! - 1, day! + 1)).toISOString().slice(0, 10);
  const event = {
    id: eventId,
    summary: `Demande mariage — ${lead.coupleName}`.slice(0, 200),
    ...(lead.location ? { location: lead.location } : {}),
    description: `Demande suivie dans Aumatly : ${appUrl}/dashboard/demandes/${lead.id}`,
    start: { date: lead.weddingDate },
    end: { date: nextDay },
  };
  let result: CalendarEvent;
  try {
    const response = await calendarRequest(accessToken, config.calendarId || 'primary', '', {
      method: 'POST',
      body: JSON.stringify(event),
    });
    const parsed = CalendarEventSchema.safeParse(response);
    if (!parsed.success) throw new GoogleCalendarError('Google Agenda a renvoyé un événement invalide.');
    result = parsed.data;
  } catch (error) {
    if (!(error instanceof GoogleCalendarError) || error.status !== 409) throw error;
    const response = await calendarRequest(accessToken, config.calendarId || 'primary', `/${eventId}`, {
      method: 'PUT',
      body: JSON.stringify(event),
    });
    const parsed = CalendarEventSchema.safeParse(response);
    if (!parsed.success) throw new GoogleCalendarError('Google Agenda a renvoyé un événement invalide.');
    result = parsed.data;
  }
  await db.update(leads).set({ googleCalendarEventId: result.id, updatedAt: new Date() })
    .where(and(eq(leads.id, lead.id), eq(leads.teamId, teamId)));
  return { id: result.id, htmlLink: result.htmlLink ?? null };
}

export async function getAgendaData(teamId: number, startDay: string, endDay: string) {
  const [bookings, blocked] = await Promise.all([
    db.select().from(leads).where(and(eq(leads.teamId, teamId), gte(leads.weddingDate, startDay), lte(leads.weddingDate, endDay))),
    db.select().from(blockedDates).where(and(eq(blockedDates.teamId, teamId), gte(blockedDates.day, startDay), lte(blockedDates.day, endDay))),
  ]);
  return { bookings, blocked };
}
