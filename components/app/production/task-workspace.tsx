'use client';

import * as React from 'react';
import Link from 'next/link';
import { CalendarClock, Check, CircleDashed, Clock, Expand, Loader2, MessageSquare, Minimize2, Timer } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { taskDetailAction } from '@/app/(app)/dashboard/taches/production-actions';
import { AssignForm, DoneButton, DurationForm, LiveRefresh, RescheduleForm, type MemberOption } from '@/components/app/production/task-forms';
import { TaskClientPanel, TaskQuotePanel, TaskThread, moment } from '@/components/app/production/task-panels';
import { NewTaskButton, type NewTaskData } from '@/components/app/production/new-task-dialog';
import { TaskProposals } from '@/components/app/production/task-proposals';
import type { TaskProposal } from '@/lib/production/proposals';
import { TEAM_EVENT } from '@/components/app/team-flux';
import type { TaskDetail, TaskSummary } from '@/lib/production/service';
import { GROUP_LABELS, buildTimeline, groupOf, remainingMinutes, type TimelineGroup } from '@/lib/production/timeline';
import { formatDuration, formatSlot } from '@/lib/production/time';
import { taskState } from '@/lib/production/labels';
import { cn } from '@/lib/utils';

type Tab = 'tache' | 'client' | 'devis' | 'discussion';
type Scope = 'moi' | 'equipe';

const slotLabel = (iso: string) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

function whenLabel(task: TaskSummary, group: TimelineGroup): string {
  if (group === 'faite') return task.doneAt ? `Faite ${moment(task.doneAt)}` : 'Faite';
  if (group === 'a_planifier') return task.deadlineAt ? `À terminer pour le ${moment(task.deadlineAt)}` : 'Sans échéance';
  return task.scheduledStart ? slotLabel(task.scheduledStart) : '';
}

/**
 * Espace des tâches, en grand : la tâche sélectionnée occupe l'écran ; à droite, l'historique dans l'ordre du temps
 * (terminées en haut, puis en cours, à planifier et à venir). Tout se met à jour en direct quand une tâche arrive.
 */
export function TaskWorkspace({ tasks, initialDetail, initialSelected, members, me, isOwner, scope, newTask, now, proposals = [] }: {
  /** Devis signés dont les tâches restent à préparer (coordination seulement). */
  proposals?: TaskProposal[];
  tasks: TaskSummary[];
  initialDetail: TaskDetail | null;
  initialSelected: number | null;
  members: MemberOption[];
  me: number;
  isOwner: boolean;
  scope: Scope;
  newTask: NewTaskData;
  now: string;
}) {
  const root = React.useRef<HTMLDivElement>(null);
  const [clock, setClock] = React.useState(() => new Date(now));
  const [selected, setSelected] = React.useState<number | null>(initialSelected);
  const [details, setDetails] = React.useState<Map<number, TaskDetail>>(() => new Map(initialDetail ? [[initialDetail.task.id, initialDetail]] : []));
  const [errors, setErrors] = React.useState<Map<number, string>>(() => new Map());
  const [tab, setTab] = React.useState<Tab>('tache');
  const [fullscreen, setFullscreen] = React.useState(false);

  React.useEffect(() => {
    const timer = setInterval(() => setClock(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const { entries } = React.useMemo(() => buildTimeline(tasks, clock, me), [tasks, clock, me]);
  // La sélection reste valable tant que la tâche est dans la liste ; sinon la tâche actuelle prend le relais.
  const fallback = React.useMemo(() => buildTimeline(tasks, clock, me).current, [tasks, clock, me]);
  const selectedId = selected && tasks.some((task) => task.id === selected) ? selected : fallback;

  const load = React.useCallback(async (taskId: number) => {
    const result = await taskDetailAction(taskId);
    if (result.ok) {
      setDetails((map) => new Map(map).set(taskId, result.detail));
      setErrors((map) => { const next = new Map(map); next.delete(taskId); return next; });
    } else {
      setErrors((map) => new Map(map).set(taskId, result.error));
    }
  }, []);

  React.useEffect(() => {
    if (selectedId && !details.has(selectedId)) void load(selectedId);
  }, [selectedId, details, load]);

  // La liste a changé (indication reçue, action faite) : la fiche ouverte est relue.
  const firstRender = React.useRef(true);
  React.useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    if (selectedId) void load(selectedId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks]);

  React.useEffect(() => {
    const onEvent = (event: Event) => {
      const taskId = (event as CustomEvent<{ taskId: number | null }>).detail?.taskId;
      if (taskId && taskId === selectedId) void load(taskId);
    };
    window.addEventListener(TEAM_EVENT, onEvent);
    return () => window.removeEventListener(TEAM_EVENT, onEvent);
  }, [selectedId, load]);

  React.useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === root.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const choose = (taskId: number) => {
    setSelected(taskId);
    setTab('tache');
    const params = new URLSearchParams(window.location.search);
    params.set('tache', String(taskId));
    window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void root.current?.requestFullscreen?.();
  };

  const detail = selectedId ? details.get(selectedId) ?? null : null;
  const summary = selectedId ? tasks.find((task) => task.id === selectedId) ?? null : null;
  const openCount = tasks.filter((task) => task.status !== 'terminee').length;

  return (
    <div ref={root} className="bg-background flex h-full min-h-0 flex-col">
      <LiveRefresh everyMs={scope === 'equipe' ? 30_000 : undefined} />
      <header className="flex flex-wrap items-center gap-3 border-b px-4 py-3 sm:px-6">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold tracking-tight">Tâches</h1>
          <p className="text-muted-foreground text-sm">{openCount ? `${openCount} à faire` : 'Rien à faire pour l’instant'}{scope === 'equipe' ? ' dans l’équipe' : ''}</p>
        </div>
        <nav aria-label="Tâches affichées" className="bg-card flex gap-1 rounded-xl border p-1">
          {([['moi', 'Les miennes'], ['equipe', 'Toute l’équipe']] as const).map(([key, text]) => (
            <Link
              key={key}
              href={key === 'moi' ? '/dashboard/agenda/taches' : '/dashboard/agenda/taches?portee=equipe'}
              aria-current={scope === key ? 'page' : undefined}
              className={cn('rounded-lg px-3 py-1.5 text-sm whitespace-nowrap transition-colors', scope === key ? 'bg-muted text-foreground font-medium' : 'text-muted-foreground hover:text-foreground')}
            >
              {text}
            </Link>
          ))}
        </nav>
        <NewTaskButton data={newTask} />
        <Button type="button" variant="ghost" size="icon" onClick={toggleFullscreen} aria-label={fullscreen ? 'Quitter le plein écran' : 'Plein écran'} title={fullscreen ? 'Quitter le plein écran' : 'Plein écran'}>
          {fullscreen ? <Minimize2 /> : <Expand />}
        </Button>
      </header>
      {isOwner && proposals.length > 0 && <TaskProposals proposals={proposals} data={newTask} className="border-b px-4 py-3 sm:px-6" />}

      {tasks.length === 0 ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <div className="max-w-md space-y-4 text-center">
            <CircleDashed className="text-muted-foreground mx-auto size-10" aria-hidden />
            <p className="text-lg font-semibold">Aucune tâche{scope === 'moi' ? ' pour vous' : ''}</p>
            <p className="text-muted-foreground text-sm">Créez-en une : la personne choisie la reçoit aussitôt, sur tous ses appareils. Depuis un devis signé, l’IA prépare la liste des tâches pour vous.</p>
            <NewTaskButton data={newTask} label="Créer une tâche" />
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <section aria-label="Tâche sélectionnée" className="min-h-0 flex-1 overflow-y-auto">
            {!summary ? null : !detail ? (
              <div className="p-6">
                {errors.get(summary.id)
                  ? <p role="alert" className="text-destructive text-sm">{errors.get(summary.id)}</p>
                  : <p role="status" className="text-muted-foreground flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin" /> Chargement de la tâche…</p>}
              </div>
            ) : (
              <CurrentTask
                detail={detail}
                group={groupOf(summary, clock)}
                clock={clock}
                tab={tab}
                setTab={setTab}
                members={members}
                me={me}
                isOwner={isOwner}
                reload={() => load(summary.id)}
              />
            )}
          </section>

          <aside aria-label="Historique des tâches" className="flex min-h-0 shrink-0 flex-col border-t lg:w-[22rem] lg:border-t-0 lg:border-l xl:w-[25rem]">
            <p className="text-muted-foreground px-4 pt-4 pb-2 text-xs font-medium tracking-wide uppercase">Historique</p>
            <Timeline entries={entries} selectedId={selectedId} me={me} onChoose={choose} />
          </aside>
        </div>
      )}
    </div>
  );
}

function Timeline({ entries, selectedId, me, onChoose }: {
  entries: ReturnType<typeof buildTimeline<TaskSummary>>['entries'];
  selectedId: number | null;
  me: number;
  onChoose: (taskId: number) => void;
}) {
  const list = React.useRef<HTMLOListElement>(null);
  React.useEffect(() => {
    list.current?.querySelector<HTMLElement>('[aria-current="true"]')?.scrollIntoView?.({ block: 'center' });
  }, [selectedId]);
  let previous: TimelineGroup | null = null;
  return (
    <ol ref={list} className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2 pb-4 lg:max-h-none">
      {entries.map(({ task, group }) => {
        const heading = group !== previous ? GROUP_LABELS[group] : null;
        previous = group;
        const active = task.id === selectedId;
        return (
          <li key={task.id}>
            {heading && <p className="text-muted-foreground px-2 pt-3 pb-1 text-[11px] font-semibold tracking-wide uppercase">{heading}</p>}
            <button
              type="button"
              onClick={() => onChoose(task.id)}
              aria-current={active ? 'true' : undefined}
              className={cn(
                'flex w-full items-start gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors',
                active ? 'border-ring/60 bg-muted' : 'hover:bg-muted/60 border-transparent',
                group === 'faite' && !active && 'opacity-60',
              )}
            >
              <span className={cn('mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border',
                group === 'faite' ? 'border-success/50 bg-success/15 text-success' : group === 'en_cours' ? 'border-ring/60 text-ring' : 'border-border text-muted-foreground')}>
                {group === 'faite' ? <Check className="size-3" aria-hidden /> : group === 'en_cours' ? <Timer className="size-3" aria-hidden /> : <Clock className="size-3" aria-hidden />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="text-muted-foreground block text-xs">{whenLabel(task, group)}</span>
                <span className={cn('line-clamp-2 block text-sm font-medium break-words', group === 'faite' && 'line-through decoration-1')}>{task.title}</span>
                <span className="text-muted-foreground block truncate text-xs">
                  {[task.assignee ? (task.assignee.id === me ? 'Vous' : task.assignee.name) : 'À confier', task.lead?.coupleName].filter(Boolean).join(' · ')}
                </span>
              </span>
              {task.late && group !== 'faite' && <Badge variant="warning" className="shrink-0">Retard</Badge>}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function CurrentTask({ detail, group, clock, tab, setTab, members, me, isOwner, reload }: {
  detail: TaskDetail;
  group: TimelineGroup;
  clock: Date;
  tab: Tab;
  setTab: (tab: Tab) => void;
  members: MemberOption[];
  me: number;
  isOwner: boolean;
  reload: () => void;
}) {
  const task = detail.task;
  const state = taskState(task);
  // Mêmes droits que le service : la personne qui réalise, celle qui a envoyé la tâche, les propriétaires.
  const canEdit = isOwner || task.assignee?.id === me || task.createdBy?.id === me;
  const canAssign = isOwner || task.createdBy?.id === me;
  const left = remainingMinutes(task, clock);
  const progress = left !== null && task.durationMinutes ? Math.min(100, Math.max(0, 100 - (left / task.durationMinutes) * 100)) : null;
  const tabs: { key: Tab; label: string }[] = [
    { key: 'tache', label: 'Tâche' },
    { key: 'client', label: 'Client' },
    { key: 'devis', label: 'Devis' },
    { key: 'discussion', label: detail.feedback.length ? `Discussion (${detail.feedback.length})` : 'Discussion' },
  ];

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 p-4 sm:p-6 lg:p-8">
      <div className="space-y-3">
        <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
          {GROUP_LABELS[group]} · {task.assignee ? `pour ${task.assignee.id === me ? 'vous' : task.assignee.name}` : 'pas encore confiée'}
          {task.createdBy ? ` · envoyée par ${task.createdBy.id === me ? 'vous' : task.createdBy.name}` : ''}
        </p>
        <h2 className="text-2xl leading-tight font-semibold tracking-tight break-words sm:text-3xl lg:text-4xl">{task.title}</h2>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Badge variant={state.variant}>{state.label}</Badge>
          {task.lead && <Link href={`/dashboard/demandes/${task.lead.id}`} className="text-muted-foreground underline-offset-4 hover:underline">{task.lead.coupleName}</Link>}
          {task.deadlineAt && <span className="text-muted-foreground">· à terminer pour le {moment(task.deadlineAt)}</span>}
        </div>
      </div>

      {task.scheduledStart && task.scheduledEnd ? (
        <div className="bg-card rounded-2xl border p-5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <CalendarClock className="text-muted-foreground size-5" aria-hidden />
            <p className="text-lg font-medium first-letter:uppercase">{formatSlot(new Date(task.scheduledStart), new Date(task.scheduledEnd))}</p>
            {task.durationMinutes && <span className="text-muted-foreground text-sm">{formatDuration(task.durationMinutes)}, marge comprise</span>}
          </div>
          {progress !== null && left !== null && (
            <div className="mt-4 space-y-1.5">
              <div className="bg-muted h-2 overflow-hidden rounded-full"><div className="bg-ring h-full rounded-full transition-all" style={{ width: `${progress}%` }} /></div>
              <p className="text-muted-foreground text-xs">Reste {formatDuration(left)} sur le créneau prévu.</p>
            </div>
          )}
        </div>
      ) : task.status !== 'terminee' && canEdit ? (
        <div className="bg-card rounded-2xl border p-5">
          <p className="mb-3 font-medium">Combien de temps faut-il, marge comprise ?</p>
          <DurationForm taskId={task.id} title={task.title} current={task.durationMinutes} onDone={reload} />
          <p className="text-muted-foreground mt-2 text-xs">La tâche se place d’elle-même sur le planning, au plus près de l’échéance, plus tôt si la charge l’exige.</p>
        </div>
      ) : null}

      <div>
        <div role="tablist" aria-label="Fiche de la tâche" className="bg-muted/50 inline-flex max-w-full gap-1 overflow-x-auto rounded-lg p-1">
          {tabs.map((entry) => (
            <button
              key={entry.key}
              type="button"
              role="tab"
              aria-selected={tab === entry.key}
              onClick={() => setTab(entry.key)}
              className={cn('flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm whitespace-nowrap transition', tab === entry.key ? 'bg-background font-medium shadow-sm' : 'text-muted-foreground hover:text-foreground')}
            >
              {entry.key === 'discussion' && <MessageSquare className="size-3.5" aria-hidden />}{entry.label}
            </button>
          ))}
        </div>

        <div className="mt-5">
          {tab === 'tache' && (
            <div role="tabpanel" aria-label="Tâche" className="space-y-6">
              {task.description
                ? <p className="text-base whitespace-pre-wrap">{task.description}</p>
                : <p className="text-muted-foreground text-sm">Pas de description.</p>}
              <dl className="grid gap-4 text-sm sm:grid-cols-3">
                <div><dt className="text-muted-foreground text-xs">Temps prévu</dt><dd className="mt-0.5">{task.durationMinutes ? formatDuration(task.durationMinutes) : 'À indiquer'}</dd></div>
                <div><dt className="text-muted-foreground text-xs">À terminer pour</dt><dd className="mt-0.5">{task.deadlineAt ? moment(task.deadlineAt) : 'Pas d’échéance'}</dd></div>
                <div><dt className="text-muted-foreground text-xs">Terminée</dt><dd className="mt-0.5">{task.doneAt ? moment(task.doneAt) : 'Pas encore'}</dd></div>
              </dl>
              {canEdit && task.status !== 'terminee' && (
                <div className="grid gap-5 rounded-2xl border p-4 sm:grid-cols-2">
                  {task.durationMinutes ? <DurationForm taskId={task.id} title={task.title} current={task.durationMinutes} onDone={reload} /> : null}
                  {task.durationMinutes ? <RescheduleForm taskId={task.id} start={task.scheduledStart} onDone={reload} /> : null}
                  {canAssign && <AssignForm taskId={task.id} assigneeId={task.assignee?.id ?? null} members={members} onDone={reload} />}
                </div>
              )}
            </div>
          )}
          {tab === 'client' && <div role="tabpanel" aria-label="Client"><TaskClientPanel client={detail.client} /></div>}
          {tab === 'devis' && <div role="tabpanel" aria-label="Devis"><TaskQuotePanel quote={detail.quote} /></div>}
          {tab === 'discussion' && <div role="tabpanel" aria-label="Discussion"><TaskThread taskId={task.id} feedback={detail.feedback} me={me} onSent={reload} /></div>}
        </div>
      </div>

      {canEdit && (
        <div className="flex flex-wrap items-center gap-3 border-t pt-5">
          <DoneButton taskId={task.id} done={task.status === 'terminee'} onDone={reload} />
          {tab !== 'discussion' && (
            <Button type="button" variant="outline" size="sm" onClick={() => setTab('discussion')}><MessageSquare /> Écrire à {task.createdBy?.id === me ? (task.assignee?.name ?? 'l’équipe') : (task.createdBy?.name ?? 'l’équipe')}</Button>
          )}
        </div>
      )}
    </div>
  );
}
