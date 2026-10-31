import type { Metadata } from 'next';
import Link from 'next/link';
import { and, eq } from 'drizzle-orm';
import { PageHeader } from '@/components/app/page-header';
import { AgendaCalendar, type AgendaItem, type AgendaView } from '@/components/app/agenda-calendar';
import { db } from '@/lib/db/drizzle';
import { destinations } from '@/lib/db/schema';
import { getAgendaData, GoogleCalendarError, calendarMonth } from '@/lib/calendar/google';
import { googleServicesOf, isOAuthGoogle } from '@/lib/google/destination';
import { requireTeam } from '@/lib/team';
import { detectDateConflicts } from '@/lib/agenda-conflicts';
import { addDays, fromKey, isDateKey, monthGrid } from '@/lib/agenda-dates';

export const metadata: Metadata = { title: 'Agenda' };
export const dynamic = 'force-dynamic';

type SearchParams = { mois?: string; vue?: string; date?: string };

export default async function AgendaPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { team } = await requireTeam();
  const params = await searchParams;
  const todayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
  const requestedMonth = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.mois ?? '') ? params.mois! : todayKey.slice(0, 7);
  const view: AgendaView = params.vue === 'semaine' || params.vue === 'jour' ? params.vue : 'mois';
  const initialDate = isDateKey(params.date) && params.date.slice(0, 7) === requestedMonth ? params.date : todayKey.slice(0, 7) === requestedMonth ? todayKey : `${requestedMonth}-01`;

  // On charge toute la grille affichée (du premier lundi au dernier dimanche) et pas seulement le mois :
  // les jours des mois voisins et les semaines à cheval sur deux mois affichent ainsi leurs événements.
  const { gridStart, gridEnd } = monthGrid(requestedMonth);
  const rangeStart = fromKey(gridStart);
  const rangeEnd = fromKey(addDays(gridEnd, 1)); // borne exclusive, comme l'ancien "premier jour du mois suivant"

  let local: Awaited<ReturnType<typeof getAgendaData>> = { bookings: [], blocked: [] };
  let destinationsForTeam: any[] = [];
  let fetchError: string | null = null;
  try {
    [local, destinationsForTeam] = await Promise.all([
      getAgendaData(team.id, gridStart, gridEnd),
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
      googleEvents = await calendarMonth(team.id, rangeStart, rangeEnd);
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

  return (
    <>
      <PageHeader title="Agenda - Gestion du calendrier" description="Calendrier synchronisé : dates de mariage suivies, événements Google Agenda et dates bloquées dans Aumatly.">
        <span className="text-sm text-muted-foreground">{googleDestination ? `Synchronisé avec ${googleDestination.config?.email ?? 'votre compte Google'}` : 'Google Agenda non connecté'}</span>
      </PageHeader>
      {calendarError && <p role="alert" className="mb-4 rounded-lg border border-warning/30 bg-warning/10 px-4 py-3 text-sm">{calendarError} <Link href="/dashboard/automatisations" className="underline">Vérifier la connexion</Link>.</p>}
      {!googleDestination && <p className="mb-4 rounded-lg border bg-card px-4 py-3 text-sm">Google Agenda n’est pas connecté. Les demandes et dates bloquées dans Aumatly restent visibles ici.</p>}
      <AgendaCalendar
        key={`${requestedMonth}|${view}|${initialDate}`}
        monthKey={requestedMonth}
        initialView={view}
        initialDate={initialDate}
        items={Object.fromEntries(itemsByDay)}
        conflictDates={[...conflictDates]}
        showGoogle={Boolean(googleDestination)}
      />
    </>
  );
}
