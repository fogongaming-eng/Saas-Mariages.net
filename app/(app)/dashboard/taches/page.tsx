import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { and, asc, eq, gte, notInArray } from 'drizzle-orm';
import { CalendarClock, ListChecks, MessageSquare, UsersRound } from 'lucide-react';
import { PageHeader } from '@/components/app/page-header';
import { CreateTaskForm, TaskStatusForm } from '@/components/app/work-task-controls';
import { DoneButton, DurationForm, LiveRefresh, NewTaskForm, OpenTaskButton } from '@/components/app/production/task-forms';
import { TaskDialog } from '@/components/app/production/task-dialog';
import { taskState } from '@/lib/production/labels';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { db } from '@/lib/db/drizzle';
import { leads } from '@/lib/db/schema';
import { listWorkTasks } from '@/lib/tasks/service';
import { listTasks, teamMembersOf, type TaskSummary } from '@/lib/production/service';
import { formatDuration, parisParts } from '@/lib/production/time';
import { requireTeam } from '@/lib/team';
import { cn } from '@/lib/utils';

export const metadata: Metadata = { title: 'Tâches' };
export const dynamic = 'force-dynamic';

type View = 'moi' | 'equipe' | 'organisation';
const VIEWS: { key: View; label: string }[] = [
  { key: 'moi', label: 'Mes tâches' },
  { key: 'equipe', label: 'Toute l’équipe' },
  { key: 'organisation', label: 'Organisation' },
];
const statusLabels = { a_faire: 'À faire', en_cours: 'En cours', terminee: 'Terminée' } as const;

const hour = (iso: string) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
const dayTitle = (dayKey: string, today: string, tomorrow: string) => dayKey === today ? 'Aujourd’hui'
  : dayKey === tomorrow ? 'Demain'
    : new Date(`${dayKey}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Paris' });
const weddingLabel = (task: TaskSummary) => task.lead ? `${task.lead.coupleName}${task.lead.weddingDate ? ` · mariage le ${task.lead.weddingDate.split('-').reverse().join('/')}` : ''}` : null;

function StateBadge({ task }: { task: TaskSummary }) {
  const state = taskState(task);
  return <Badge variant={state.variant}>{state.label}</Badge>;
}

type Step = Awaited<ReturnType<typeof listWorkTasks>>[number];

/** Étape d'organisation et ses sous-étapes (prérequis : une étape ne se termine pas avant ses blocages). */
function OrganisationStep({ task, all, depth }: { task: Step; all: Step[]; depth: number }) {
  const subtasks = all.filter((candidate) => candidate.parentId === task.id);
  const blockedBy = task.dependencies.filter((dependency) => dependency.status !== 'terminee');
  return (
    <li className="space-y-2">
      <div className="grid min-w-0 gap-3 rounded-md border px-3 py-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] md:items-center" style={{ marginInlineStart: Math.min(depth * 16, 64) }}>
        <div className="min-w-0 space-y-1">
          <div className="flex min-w-0 flex-wrap items-center gap-2"><p className="min-w-0 text-sm font-medium break-words">{task.title}</p><Badge variant={task.status === 'terminee' ? 'success' : task.status === 'en_cours' ? 'warning' : 'muted'}>{statusLabels[task.status]}</Badge>{subtasks.length > 0 && <span className="text-muted-foreground text-xs">{subtasks.filter((subtask) => subtask.status === 'terminee').length}/{subtasks.length} sous-tâches</span>}</div>
          {task.description && <p className="text-muted-foreground text-sm whitespace-pre-wrap">{task.description}</p>}
          {task.dueDate && <p className="text-muted-foreground text-xs">Échéance : {task.dueDate}</p>}
          {task.dependencies.length > 0 && <p className="text-muted-foreground text-xs">Prérequis : {task.dependencies.map((dependency) => dependency.title).join(', ')}</p>}
        </div>
        <TaskStatusForm taskId={task.id} status={task.status} blockedBy={blockedBy} />
      </div>
      {subtasks.length > 0 && <ul className="space-y-2 border-s ps-3">{subtasks.map((subtask) => <OrganisationStep key={subtask.id} task={subtask} all={all} depth={depth + 1} />)}</ul>}
    </li>
  );
}

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ vue?: string }> }) {
  const { team, user, role } = await requireTeam();
  const params = await searchParams;
  const view: View = params.vue === 'equipe' || params.vue === 'organisation' ? params.vue : 'moi';
  const isOwner = role === 'owner';
  const today = parisParts(new Date()).day;
  const tomorrow = parisParts(new Date(Date.now() + 86_400_000)).day;
  const [members, mine, everyone, couples, generic] = await Promise.all([
    teamMembersOf(team.id),
    view === 'moi' ? listTasks(team.id, { assigneeId: user.id }) : Promise.resolve([] as TaskSummary[]),
    view === 'equipe' ? listTasks(team.id) : Promise.resolve([] as TaskSummary[]),
    view === 'equipe'
      ? db.select({ id: leads.id, coupleName: leads.coupleName, weddingDate: leads.weddingDate }).from(leads)
        .where(and(eq(leads.teamId, team.id), gte(leads.weddingDate, today), notInArray(leads.status, ['perdu'])))
        .orderBy(asc(leads.weddingDate)).limit(100)
      : Promise.resolve([]),
    view === 'organisation' ? listWorkTasks(db as never, team.id) : Promise.resolve([]),
  ]);
  const memberOptions = members.map((member) => ({ userId: member.userId, name: member.name, job: member.job }));

  const toEstimate = mine.filter((task) => !task.durationMinutes);
  const planned = mine.filter((task) => task.durationMinutes && task.scheduledStart);
  const byDay = new Map<string, TaskSummary[]>();
  for (const task of planned) {
    const key = parisParts(new Date(task.scheduledStart!)).day;
    byDay.set(key, [...(byDay.get(key) ?? []), task]);
  }
  const byCouple = new Map<string, TaskSummary[]>();
  for (const task of everyone) {
    const key = task.lead ? `${task.lead.weddingDate ?? '9999'}|${task.lead.coupleName}` : '~|Sans couple';
    byCouple.set(key, [...(byCouple.get(key) ?? []), task]);
  }

  return (
    <>
      <PageHeader title="Tâches" description="Ce que chacun a à faire, mis à jour en direct sur tous les appareils de l’équipe." />
      <LiveRefresh everyMs={view === 'equipe' ? 30_000 : undefined} />
      <nav aria-label="Vues des tâches" className="bg-muted/50 mb-6 inline-flex flex-wrap rounded-lg p-1">
        {VIEWS.map((entry) => (
          <Link
            key={entry.key}
            href={entry.key === 'moi' ? '/dashboard/taches' : `/dashboard/taches?vue=${entry.key}`}
            aria-current={view === entry.key ? 'page' : undefined}
            className={cn('rounded-md px-3 py-1.5 text-sm transition', view === entry.key ? 'bg-background font-medium shadow-sm' : 'text-muted-foreground hover:text-foreground')}
          >
            {entry.label}
          </Link>
        ))}
      </nav>

      {members.length < 2 && view !== 'organisation' && (
        <p className="bg-card mb-6 rounded-lg border px-4 py-3 text-sm">
          Vous êtes seul dans l’espace pour l’instant : <Link href="/dashboard/equipe" className="font-medium underline-offset-4 hover:underline">invitez votre équipe</Link> pour lui envoyer des tâches, sur ses propres appareils.
        </p>
      )}

      {view === 'moi' && (
        <div className="space-y-8">
          <section aria-labelledby="a-estimer" className="space-y-3">
            <h2 id="a-estimer" className="flex items-center gap-2 text-lg font-semibold"><ListChecks className="text-muted-foreground size-5" aria-hidden /> Temps à indiquer <span className="text-muted-foreground text-sm font-normal">{toEstimate.length}</span></h2>
            {toEstimate.length === 0 ? <p className="text-muted-foreground text-sm">Rien à estimer.</p> : (
              <ul className="grid gap-3 md:grid-cols-2">
                {toEstimate.map((task) => (
                  <li key={task.id}>
                    <Card>
                      <CardHeader className="pb-2">
                        <CardTitle className="text-base leading-snug break-words">{task.title}</CardTitle>
                        <CardDescription>{[weddingLabel(task), task.createdBy ? `envoyée par ${task.createdBy.id === user.id ? 'vous' : task.createdBy.name}` : null].filter(Boolean).join(' · ')}</CardDescription>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        {task.description && <p className="text-muted-foreground line-clamp-3 text-sm whitespace-pre-wrap">{task.description}</p>}
                        <DurationForm taskId={task.id} title={task.title} />
                        <OpenTaskButton taskId={task.id} label="Voir la fiche" />
                      </CardContent>
                    </Card>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="mon-planning" className="space-y-3">
            <h2 id="mon-planning" className="flex items-center gap-2 text-lg font-semibold"><CalendarClock className="text-muted-foreground size-5" aria-hidden /> Mon planning</h2>
            {byDay.size === 0 ? (
              <p className="text-muted-foreground rounded-md border border-dashed px-4 py-8 text-center text-sm">Rien de prévu. Les tâches qu’on vous envoie arrivent ici, en direct ; indiquez leur temps et elles se placent d’elles-mêmes.</p>
            ) : [...byDay.entries()].map(([key, tasks]) => (
              <div key={key} className="space-y-2">
                <h3 className={cn('text-sm font-semibold first-letter:uppercase', key < today && 'text-warning')}>{dayTitle(key, today, tomorrow)}{key < today ? ' — en retard' : ''}</h3>
                <ul className="divide-y rounded-xl border">
                  {tasks.map((task) => (
                    <li key={task.id} className="flex flex-wrap items-center gap-3 px-3 py-3 sm:px-4">
                      <span className="text-muted-foreground w-24 shrink-0 text-sm tabular-nums">{hour(task.scheduledStart!)}–{hour(task.scheduledEnd!)}</span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium break-words">{task.title}</p>
                        <p className="text-muted-foreground truncate text-xs">{[weddingLabel(task), formatDuration(task.durationMinutes!)].filter(Boolean).join(' · ')}</p>
                      </div>
                      {task.late && <StateBadge task={task} />}
                      {task.feedbackCount > 0 && <span className="text-muted-foreground flex items-center gap-1 text-xs"><MessageSquare className="size-3.5" aria-hidden />{task.feedbackCount}</span>}
                      <OpenTaskButton taskId={task.id} />
                      <DoneButton taskId={task.id} done={false} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        </div>
      )}

      {view === 'equipe' && (
        <div className="space-y-8">
          <Card>
            <CardHeader><CardTitle>Envoyer une tâche</CardTitle><CardDescription>La personne la voit aussitôt sur ses appareils, indique son temps, et la tâche se place sur son planning avant l’échéance.</CardDescription></CardHeader>
            <CardContent><NewTaskForm members={memberOptions} leads={couples} me={user.id} /></CardContent>
          </Card>
          <section aria-labelledby="toute-equipe" className="space-y-4">
            <h2 id="toute-equipe" className="flex items-center gap-2 text-lg font-semibold"><UsersRound className="text-muted-foreground size-5" aria-hidden /> En cours <span className="text-muted-foreground text-sm font-normal">{everyone.length}</span></h2>
            {everyone.length === 0 ? <p className="text-muted-foreground rounded-md border border-dashed px-4 py-8 text-center text-sm">Aucune tâche en cours.</p> : (
              [...byCouple.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, tasks]) => (
                <div key={key} className="space-y-2">
                  <h3 className="text-sm font-semibold">{key.split('|')[1]}{tasks[0]?.lead?.weddingDate ? <span className="text-muted-foreground font-normal"> · mariage le {tasks[0].lead.weddingDate.split('-').reverse().join('/')}</span> : null}</h3>
                  <ul className="divide-y rounded-xl border">
                    {tasks.map((task) => (
                      <li key={task.id} className="flex flex-wrap items-center gap-3 px-3 py-3 sm:px-4">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium break-words">{task.title}</p>
                          <p className="text-muted-foreground truncate text-xs">
                            {task.assignee ? task.assignee.name : 'Pas encore confiée'}
                            {task.scheduledStart ? ` · ${new Date(task.scheduledStart).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Paris' })} ${hour(task.scheduledStart)}` : ''}
                            {task.durationMinutes ? ` · ${formatDuration(task.durationMinutes)}` : ''}
                          </p>
                        </div>
                        <StateBadge task={task} />
                        {task.feedbackCount > 0 && <span className="text-muted-foreground flex items-center gap-1 text-xs"><MessageSquare className="size-3.5" aria-hidden />{task.feedbackCount}</span>}
                        <OpenTaskButton taskId={task.id} />
                      </li>
                    ))}
                  </ul>
                </div>
              ))
            )}
          </section>
        </div>
      )}

      {view === 'organisation' && (
        <>
          <Card>
            <CardHeader><CardTitle>Nouvelle étape d’organisation</CardTitle><CardDescription>Découpez un projet en sous-tâches et indiquez leurs prérequis.</CardDescription></CardHeader>
            <CardContent><CreateTaskForm tasks={generic.map(({ id, title, status }) => ({ id, title, status }))} /></CardContent>
          </Card>
          <section className="mt-6 space-y-2" aria-label="Étapes d’organisation">
            {generic.length === 0 ? <p className="text-muted-foreground rounded-md border border-dashed px-4 py-8 text-center text-sm">Aucune étape pour le moment.</p> : (
              <ul className="space-y-2">{generic.filter((task) => task.parentId === null).map((task) => <OrganisationStep key={task.id} task={task} all={generic} depth={0} />)}</ul>
            )}
          </section>
        </>
      )}

      <Suspense fallback={null}><TaskDialog members={memberOptions} me={user.id} isOwner={isOwner} /></Suspense>
    </>
  );
}
