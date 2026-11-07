import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/app/page-header';
import { AgendaCalendar, type AgendaItem, type AgendaView } from '@/components/app/agenda-calendar';
import { GoogleCalendarEventEditor } from '@/components/app/calendar-event-controls';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { getAgendaData, GoogleCalendarError, calendarMonth } from '@/lib/calendar/google';
import { detectDateConflicts } from '@/lib/agenda-conflicts';
import { addDays, fromKey, isDateKey, monthGrid } from '@/lib/agenda-dates';
import { googleDestinationsForTeam } from '@/lib/google/connection';
import { requireTeam } from '@/lib/team';
import { createAgendaEventAction } from './actions';
import { listTasks, scheduledBetween } from '@/lib/production/service';
import { formatDuration, parisParts } from '@/lib/production/time';
import { taskState } from '@/lib/production/labels';
import { LiveRefresh } from '@/components/app/production/task-forms';
import { NewTaskButton } from '@/components/app/production/new-task-dialog';
import { newTaskData } from '@/lib/production/new-task-data';
import { Badge } from '@/components/ui/badge';

export const metadata: Metadata = { title: 'Agenda' };
export const dynamic = 'force-dynamic';

type SearchParams = { mois?: string; vue?: string; date?: string };

export default async function AgendaPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { team, user } = await requireTeam();
  const params = await searchParams;
  const todayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
  const requestedMonth = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.mois ?? '') ? params.mois! : todayKey.slice(0, 7);
  const view: AgendaView = params.vue === 'semaine' || params.vue === 'jour' ? params.vue : 'mois';
  const initialDate = isDateKey(params.date) && params.date.slice(0, 7) === requestedMonth
    ? params.date
    : todayKey.slice(0, 7) === requestedMonth ? todayKey : `${requestedMonth}-01`;

  // Toute la grille affichée (du premier lundi au dernier dimanche) : les jours des mois voisins ont leurs événements.
  const { gridStart, gridEnd } = monthGrid(requestedMonth);
  const rangeStart = fromKey(gridStart);
  const rangeEnd = fromKey(addDays(gridEnd, 1));

  const [local, googleDestinations, production, remaining, taskData] = await Promise.all([
    getAgendaData(team.id, gridStart, gridEnd),
    googleDestinationsForTeam(team.id, 'calendar'),
    scheduledBetween(team.id, rangeStart, rangeEnd),
    listTasks(team.id),
    newTaskData(team.id, user.id),
  ]);
  // Chaque compte Google autorisé est lu à chaque affichage, directement chez Google : aucun cache local.
  const calendars = await Promise.all(googleDestinations.map(async (destination) => {
    const email = destination.config.email ?? 'Compte Google';
    try {
      return { destinationId: destination.id, email, events: await calendarMonth(team.id, rangeStart, rangeEnd, destination.id), error: null };
    } catch (error) {
      return { destinationId: destination.id, email, events: [], error: error instanceof GoogleCalendarError ? error.message : 'La lecture de Google Agenda a échoué.' };
    }
  }));
  const failed = calendars.filter((calendar) => calendar.error);
  const googleEvents = calendars.flatMap((calendar) => calendar.events.flatMap((event) => event.day
    ? [{ ...event, day: event.day, destinationId: calendar.destinationId, email: calendar.email }]
    : []));

  const conflictDates = new Set(detectDateConflicts(local.bookings).map((conflict) => conflict.date));
  const itemsByDay = new Map<string, AgendaItem[]>();
  const add = (day: string, item: AgendaItem) => itemsByDay.set(day, [...(itemsByDay.get(day) ?? []), item]);
  const linkedGoogleIds = new Set(local.bookings.map((lead) => lead.googleCalendarEventId).filter(Boolean));
  for (const lead of local.bookings) {
    add(lead.weddingDate!, { id: `lead-${lead.id}`, label: lead.coupleName, kind: 'mariage', href: `/dashboard/demandes/${lead.id}`, location: lead.location });
  }
  for (const date of local.blocked) add(date.day, { id: `bloquee-${date.day}`, label: date.note || 'Date bloquée', kind: 'reserve' });
  // Tâches de l'équipe placées sur le planning (heure de Paris), avec la personne qui les réalise.
  const clock = (iso: string) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
  for (const task of production) {
    if (!task.scheduledStart || !task.scheduledEnd || task.status === 'terminee') continue;
    const startDay = parisParts(new Date(task.scheduledStart)).day;
    const sameDay = startDay === parisParts(new Date(task.scheduledEnd)).day;
    add(startDay, {
      id: `tache-${task.id}`,
      label: `${task.title}${task.assignee ? ` · ${task.assignee.name}` : ''}`,
      kind: 'production',
      href: `/dashboard/agenda/taches?tache=${task.id}`,
      startTime: clock(task.scheduledStart),
      endTime: sameDay ? clock(task.scheduledEnd) : '23:59',
    });
  }
  for (const event of googleEvents) {
    if (linkedGoogleIds.has(event.id)) continue;
    add(event.day, {
      id: `google-${event.destinationId}-${event.id}`,
      label: event.summary,
      kind: 'google',
      location: event.location,
      googleUrl: event.htmlLink,
      startTime: event.startTime,
      endTime: event.endTime,
    });
  }
  const monthEvents = googleEvents.filter((event) => event.day.slice(0, 7) === requestedMonth);
  const accounts = googleDestinations.map((destination) => ({ id: destination.id, email: destination.config.email ?? 'Compte Google' }));

  return (
    <>
      <PageHeader title="Agenda" description="Vos événements, les tâches de l’équipe, vos dates bloquées et vos événements Google Agenda, lus en direct.">
        <NewTaskButton data={taskData} />
        {accounts.length > 0 && (
          <span className="text-muted-foreground text-sm">Synchronisé avec {accounts.map((account) => account.email).join(', ')}</span>
        )}
        {/* Lien simple, pas <Link> : Next préchargerait la route, ouvrant une autorisation Google à chaque affichage.
            Une seule autorisation relie Agenda et toutes les autres applications Google. */}
        {!accounts.length && <Button asChild variant="outline"><a href="/api/google/start">Connecter Google</a></Button>}
      </PageHeader>
      {failed.length > 0 && (
        <p role="alert" className="mb-4 rounded-lg border border-warning/30 bg-warning/10 px-4 py-3 text-sm">
          {failed.map((calendar) => `${calendar.email} : ${calendar.error}`).join(' · ')} <Link href="/dashboard/automatisations" className="underline">Vérifier la connexion</Link>.
        </p>
      )}
      {!accounts.length && (
        <p className="mb-4 rounded-lg border bg-card px-4 py-3 text-sm">
          Google Agenda n’est pas encore relié : « Connecter Google » le relie avec vos autres applications Google, en une
          autorisation. D’ici là, les demandes et dates bloquées dans Aumatly restent visibles ici, et vous pouvez bloquer une date.
        </p>
      )}
      <AgendaCalendar
        key={`${requestedMonth}|${view}|${initialDate}`}
        monthKey={requestedMonth}
        initialView={view}
        initialDate={initialDate}
        items={Object.fromEntries(itemsByDay)}
        conflictDates={[...conflictDates]}
        showGoogle={accounts.length > 0}
        calendars={accounts}
        onCreate={createAgendaEventAction}
      />
      <LiveRefresh />
      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-3">Tâches restantes <Link href="/dashboard/agenda/taches?portee=equipe" className="text-muted-foreground text-sm font-normal underline-offset-4 hover:underline">Ouvrir en grand</Link></CardTitle>
          <CardDescription>Les tâches de l’équipe, de la plus proche à la plus lointaine : la liste se met à jour d’elle-même.</CardDescription>
        </CardHeader>
        <CardContent>
          {remaining.length === 0 ? (
            <p className="text-muted-foreground text-sm">Aucune tâche en cours. « Nouvelle tâche » en crée une ; depuis un devis, l’IA prépare la liste pour vous.</p>
          ) : (
            <ul className="divide-y">
              {remaining.slice(0, 30).map((task) => {
                const state = taskState(task);
                return (
                  <li key={task.id} className="flex flex-wrap items-center gap-2 py-2.5 text-sm">
                    <Link href={`/dashboard/agenda/taches?tache=${task.id}`} className="min-w-0 flex-1 truncate font-medium underline-offset-4 hover:underline">{task.title}</Link>
                    <span className="text-muted-foreground text-xs">
                      {[task.assignee?.name ?? 'à confier', task.lead?.coupleName, task.scheduledStart ? `${new Date(task.scheduledStart).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Paris' })} ${clock(task.scheduledStart)}` : null, task.durationMinutes ? formatDuration(task.durationMinutes) : null].filter(Boolean).join(' · ')}
                    </span>
                    <Badge variant={state.variant}>{state.label}</Badge>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
      {accounts.length > 0 && (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle>Événements Google Agenda du mois</CardTitle>
            <CardDescription>Créez un événement depuis le calendrier ci-dessus. Les modifications sont écrites dans le compte Google concerné, puis relues chez Google.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="divide-y">
              {monthEvents.length === 0 ? <p className="text-muted-foreground py-3 text-sm">Aucun événement Google sur ce mois.</p> : monthEvents.map((event) => (
                <div key={`${event.destinationId}-${event.id}`} className="grid min-w-0 gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:items-center">
                  <div className="min-w-0 text-sm">
                    <p className="truncate font-medium">{event.summary}</p>
                    <p className="text-muted-foreground truncate text-xs">{event.day}{event.startTime ? ` · ${event.startTime}` : ''} · {event.email}{event.location ? ` · ${event.location}` : ''}</p>
                  </div>
                  <GoogleCalendarEventEditor event={{ id: event.id, destinationId: event.destinationId, summary: event.summary, day: event.day, location: event.location, startTime: event.startTime, endTime: event.endTime }} />
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </>
  );
}
