import type { Metadata } from 'next';
import Link from 'next/link';
import { randomUUID } from 'node:crypto';
import { CalendarDays, ChevronLeft, ChevronRight, ExternalLink } from 'lucide-react';
import { PageHeader } from '@/components/app/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { getAgendaData, GoogleCalendarError, calendarMonth } from '@/lib/calendar/google';
import { googleDestinationsForTeam } from '@/lib/google/connection';
import { requireTeam } from '@/lib/team';
import { cn } from '@/lib/utils';
import { CreateGoogleCalendarEventForm, GoogleCalendarEventEditor } from '@/components/app/calendar-event-controls';

export const metadata: Metadata = { title: 'Agenda' };
export const dynamic = 'force-dynamic';

type AgendaItem = { label: string; kind: 'mariage' | 'reserve' | 'google'; href?: string; location?: string | null; googleUrl?: string | null; googleEvent?: { id: string; destinationId: number; summary: string; day: string; location: string | null } };
const monthLabel = (date: Date) => new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date);
const weekDays = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

export default async function AgendaPage({ searchParams }: { searchParams: Promise<{ mois?: string }> }) {
  const { team } = await requireTeam();
  const params = await searchParams;
  const requestedMonth = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.mois ?? '') ? params.mois! : new Date().toISOString().slice(0, 7);
  const [year, month] = requestedMonth.split('-').map(Number);
  const start = new Date(Date.UTC(year!, month! - 1, 1));
  const nextMonth = new Date(Date.UTC(year!, month!, 1));
  const endDay = new Date(nextMonth.getTime() - 86400000).toISOString().slice(0, 10);
  const startDay = start.toISOString().slice(0, 10);
  const [local, googleDestinations] = await Promise.all([
    getAgendaData(team.id, startDay, endDay),
    googleDestinationsForTeam(team.id, 'calendar'),
  ]);
  const calendars = await Promise.all(googleDestinations.map(async (destination) => {
    try {
      return { destinationId: destination.id, email: destination.config.email ?? '', events: await calendarMonth(team.id, start, nextMonth, destination.id), error: null };
    } catch (error) {
      return { destinationId: destination.id, email: destination.config.email ?? '', events: [], error: error instanceof GoogleCalendarError ? error.message : 'La lecture de Google Agenda a échoué.' };
    }
  }));
  const calendarError = calendars.find((calendar) => calendar.error)?.error ?? null;
  const googleEvents = calendars.flatMap((calendar) => calendar.events.flatMap((event) => event.day
    ? [{ ...event, day: event.day, destinationId: calendar.destinationId, email: calendar.email }]
    : []));

  const itemsByDay = new Map<string, AgendaItem[]>();
  const add = (day: string, item: AgendaItem) => itemsByDay.set(day, [...(itemsByDay.get(day) ?? []), item]);
  const linkedGoogleIds = new Set(local.bookings.map((lead) => lead.googleCalendarEventId).filter(Boolean));
  for (const lead of local.bookings) add(lead.weddingDate!, {
    label: lead.coupleName,
    kind: 'mariage',
    href: `/dashboard/demandes/${lead.id}`,
    location: lead.location,
  });
  for (const date of local.blocked) add(date.day, { label: date.note || 'Date bloquée', kind: 'reserve' });
  for (const event of googleEvents) {
    if (!event.day || linkedGoogleIds.has(event.id)) continue;
    add(event.day, {
      label: event.summary, kind: 'google', location: event.location, googleUrl: event.htmlLink,
      googleEvent: { id: event.id, destinationId: event.destinationId, summary: event.summary, day: event.day, location: event.location },
    });
  }

  const offset = (start.getUTCDay() + 6) % 7;
  const cellCount = Math.ceil((offset + new Date(Date.UTC(year!, month!, 0)).getUTCDate()) / 7) * 7;
  const cells = Array.from({ length: cellCount }, (_, index) => {
    const day = new Date(Date.UTC(year!, month! - 1, index - offset + 1));
    return { day, key: day.toISOString().slice(0, 10), inMonth: day.getUTCMonth() === month! - 1 };
  });
  const moveMonth = (delta: number) => {
    const moved = new Date(Date.UTC(year!, month! - 1 + delta, 1));
    return `/dashboard/agenda?mois=${moved.toISOString().slice(0, 7)}`;
  };

  return (
    <>
      <PageHeader title="Agenda" description="Les dates de mariage suivies dans Aumatly, vos dates bloquées et les événements Google Agenda autorisés.">
        {/* Lien simple, pas <Link> : Next préchargerait la route en production, ouvrant une autorisation Google à chaque affichage. */}
        <Button asChild variant="outline"><a href="/api/google/start?services=calendar">Connecter Google Agenda</a></Button>
      </PageHeader>
      {calendarError && <p role="alert" className="mb-4 rounded-lg border bg-card px-4 py-3 text-sm">Au moins un calendrier Google n’a pas pu être lu : {calendarError}</p>}
      {!googleDestinations.length && <p className="mb-4 rounded-lg border bg-card px-4 py-3 text-sm">Google Agenda n’est pas connecté. Les demandes et dates bloquées dans Aumatly restent visibles ici.</p>}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <div><CardTitle className="capitalize">{monthLabel(start)}</CardTitle><CardDescription>Fuseau du calendrier Google respecté pour les événements externes.</CardDescription></div>
          <div className="flex gap-1">
            <Button asChild size="icon" variant="outline" aria-label="Mois précédent"><Link href={moveMonth(-1)}><ChevronLeft /></Link></Button>
            <Button asChild size="icon" variant="outline" aria-label="Mois suivant"><Link href={moveMonth(1)}><ChevronRight /></Link></Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border bg-border">
            {weekDays.map((day) => <div key={day} className="bg-muted px-1 py-2 text-center text-xs font-medium sm:px-2">{day}</div>)}
            {cells.map(({ day, key, inMonth }) => {
              const events = itemsByDay.get(key) ?? [];
              return (
                <div key={key} className={cn('min-h-24 min-w-0 bg-card p-1 sm:min-h-32 sm:p-2', !inMonth && 'bg-muted/30 text-muted-foreground')}>
                  <p className="mb-1 text-right text-xs tabular-nums">{day.getUTCDate()}</p>
                  <ul className="space-y-1">
                    {events.slice(0, 2).map((event, index) => (
                      <li key={`${event.kind}-${index}`} className="min-w-0">
                        {event.href ? (
                          <Link href={event.href} title={event.label} className="block truncate rounded bg-primary/10 px-1 py-0.5 text-[10px] text-primary sm:text-xs">{event.label}</Link>
                        ) : event.googleUrl ? (
                          <a href={event.googleUrl} target="_blank" rel="noreferrer" title={event.label} className="block truncate rounded bg-muted px-1 py-0.5 text-[10px] sm:text-xs">{event.label}</a>
                        ) : (
                          <span title={event.label} className={cn('block truncate rounded px-1 py-0.5 text-[10px] sm:text-xs', event.kind === 'reserve' ? 'bg-warning/15 text-warning' : 'bg-muted')}>{event.label}</span>
                        )}
                      </li>
                    ))}
                    {events.length > 2 && <li className="text-muted-foreground px-1 text-[10px]">+{events.length - 2} autres</li>}
                  </ul>
                </div>
              );
            })}
          </div>
          <div className="mt-3 flex flex-wrap gap-3 text-xs">
            <Badge variant="secondary"><CalendarDays /> Demande Aumatly</Badge>
            <Badge variant="warning">Date bloquée</Badge>
            {googleDestinations.length > 0 && <Badge variant="muted"><ExternalLink /> Google Agenda</Badge>}
          </div>
        </CardContent>
      </Card>
      <Card className="mt-4">
        <CardHeader>
          <CardTitle>Événements Google Agenda</CardTitle>
          <CardDescription>Les changements sont écrits dans le compte Google choisi et relus depuis Google à chaque affichage.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <CreateGoogleCalendarEventForm destinations={googleDestinations.map((destination) => ({ id: destination.id, email: destination.config.email ?? 'Compte Google' }))} day={startDay} requestKey={randomUUID()} />
          <div className="divide-y">
            {googleEvents.length === 0 ? <p className="text-muted-foreground py-3 text-sm">Aucun événement Google sur ce mois.</p> : googleEvents.map((event) => (
              <div key={`${event.destinationId}-${event.id}`} className="grid min-w-0 gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:items-center">
                <div className="min-w-0 text-sm">
                  <p className="truncate font-medium">{event.summary}</p>
                  <p className="text-muted-foreground truncate text-xs">{event.day} · {event.email}{event.location ? ` · ${event.location}` : ''}</p>
                </div>
                <GoogleCalendarEventEditor event={{ id: event.id, destinationId: event.destinationId, summary: event.summary, day: event.day, location: event.location }} />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </>
  );
}
