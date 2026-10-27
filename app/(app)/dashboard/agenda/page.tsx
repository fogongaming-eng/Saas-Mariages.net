import type { Metadata } from 'next';
import Link from 'next/link';
import { and, eq } from 'drizzle-orm';
import { CalendarDays, ChevronLeft, ChevronRight, ExternalLink } from 'lucide-react';
import { PageHeader } from '@/components/app/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { db } from '@/lib/db/drizzle';
import { destinations } from '@/lib/db/schema';
import { getAgendaData, GoogleCalendarError, calendarMonth } from '@/lib/calendar/google';
import { googleServicesOf, isOAuthGoogle } from '@/lib/google/destination';
import { requireTeam } from '@/lib/team';
import { cn } from '@/lib/utils';
import { detectDateConflicts } from '@/lib/agenda-conflicts';

export const metadata: Metadata = { title: 'Agenda' };
export const dynamic = 'force-dynamic';

type AgendaItem = { label: string; kind: 'mariage' | 'reserve' | 'google'; href?: string; location?: string | null; googleUrl?: string | null };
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
  let local: Awaited<ReturnType<typeof getAgendaData>> = { bookings: [], blocked: [] };
  let destinationsForTeam: any[] = [];
  let fetchError: string | null = null;
  try {
    [local, destinationsForTeam] = await Promise.all([
      getAgendaData(team.id, startDay, endDay),
      db.select().from(destinations).where(and(eq(destinations.teamId, team.id), eq(destinations.kind, 'google'))),
    ]);
  } catch (error) {
    fetchError = error instanceof Error ? error.message : 'La lecture de l’agenda a échoué.';
  }
  const googleDestination = destinationsForTeam.find((row) => row.enabled && isOAuthGoogle(row.kind, row.config) && googleServicesOf(row.config).includes('calendar'));
  let googleEvents: Awaited<ReturnType<typeof calendarMonth>> = [];
  let calendarError: string | null = null;
  if (googleDestination) {
    try {
      googleEvents = await calendarMonth(team.id, start, nextMonth);
    } catch (error) {
      calendarError = error instanceof GoogleCalendarError ? error.message : 'La lecture de Google Agenda a échoué.';
    }
  }

  if (fetchError) {
    return (
      <>
        <PageHeader title="Agenda - Vue d'ensemble des dates" description="Calendrier complet : dates de mariage suivies, dates bloquées et événements Google Agenda synchronisés dans Aumatly." />
        <p role="alert" className="rounded-lg border border-warning/30 bg-warning/10 px-4 py-3 text-sm">{fetchError}</p>
      </>
    );
  }

  const conflictDates = new Set(detectDateConflicts(local.bookings).map((conflict) => conflict.date));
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
    add(event.day, { label: event.summary, kind: 'google', location: event.location, googleUrl: event.htmlLink });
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
      <PageHeader title="Agenda - Gestion du calendrier" description="Calendrier synchronisé : dates de mariage suivies, événements Google Agenda et dates bloquées dans Aumatly.">
        <span className="text-sm text-muted-foreground">{googleDestination ? `Synchronisé avec ${googleDestination.config?.email ?? 'votre compte Google'}` : 'Google Agenda non connecté'}</span>
      </PageHeader>
      {calendarError && <p role="alert" className="mb-4 rounded-lg border border-warning/30 bg-warning/10 px-4 py-3 text-sm">{calendarError} <Link href="/dashboard/automatisations" className="underline">Vérifier la connexion</Link>.</p>}
      {!googleDestination && <p className="mb-4 rounded-lg border bg-card px-4 py-3 text-sm">Google Agenda n’est pas connecté. Les demandes et dates bloquées dans Aumatly restent visibles ici.</p>}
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
                <div key={key} className={cn('min-h-24 min-w-0 bg-card p-1 sm:min-h-32 sm:p-2', !inMonth && 'bg-muted/30 text-muted-foreground', conflictDates.has(key) && 'bg-orange-500/15 ring-2 ring-orange-500/60')}>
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
            {googleDestination && <Badge variant="muted"><ExternalLink /> Google Agenda</Badge>}
          </div>
        </CardContent>
      </Card>
    </>
  );
}
