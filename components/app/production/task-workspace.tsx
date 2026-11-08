'use client';

import * as React from 'react';
import { useActionState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { CalendarClock, Expand, ListChecks, Loader2, Minimize2, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { EmptyState } from '@/components/ui/empty-state';
import TactileSheet from '@/components/ui/tactile-sheet';
import { useToast } from '@/components/ui/toaster';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SubmitButton } from '@/components/submit-button';
import { ListRow } from '@/components/app/list-row';
import { PageHeader } from '@/components/app/page-header';
import {
  deleteTaskAction, restoreTaskAction, taskDetailAction, updateTaskAction, type ProductionState,
} from '@/app/(app)/dashboard/taches/production-actions';
import {
  ActionNotice, AssignForm, DoneButton, DoneToggle, DurationForm, LiveRefresh, RescheduleForm, localInput, useAfter, type MemberOption,
} from '@/components/app/production/task-forms';
import { TaskClientPanel, TaskQuotePanel, TaskThread, moment } from '@/components/app/production/task-panels';
import { NewTaskButton, type NewTaskData } from '@/components/app/production/new-task-dialog';
import { TaskProposals } from '@/components/app/production/task-proposals';
import type { TaskProposal } from '@/lib/production/proposals';
import { TEAM_EVENT } from '@/components/app/team-flux';
import type { TaskDetail, TaskSummary } from '@/lib/production/service';
import { groupTasks } from '@/lib/production/groups';
import { remainingMinutes } from '@/lib/production/timeline';
import { formatDuration, formatSlot } from '@/lib/production/time';
import { taskState } from '@/lib/production/labels';
import { cn } from '@/lib/utils';

type PanelTab = 'details' | 'planning' | 'equipe' | 'echanges';
type Scope = 'moi' | 'equipe';

const noop = () => () => {};
const slotLabel = (iso: string) =>
  new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
const durationInput = (minutes: number | null) => (minutes ? `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}` : '');

/** « mar. 10 nov., 14:00 », la personne, le client : ce qu'il faut savoir sans ouvrir la tâche. */
function rowMeta(task: TaskSummary, me: number): string {
  const when = task.status === 'terminee'
    ? task.doneAt ? `Terminée ${moment(task.doneAt)}` : 'Terminée'
    : task.scheduledStart ? slotLabel(task.scheduledStart)
      : task.deadlineAt ? `Pour le ${moment(task.deadlineAt)}` : 'Sans date';
  const who = task.assignee ? (task.assignee.id === me ? 'vous' : task.assignee.name) : 'à confier';
  return [when, who, task.lead?.coupleName].filter(Boolean).join(', ');
}

/** Le bouton « … » d'une ligne : Modifier ; Supprimer pour la personne qui l'a créée et les propriétaires. */
function RowMenu({ task, canDelete, onEdit, onDelete }: { task: TaskSummary; canDelete: boolean; onEdit: () => void; onDelete: () => void }) {
  const mounted = React.useSyncExternalStore(noop, () => true, () => false);
  const trigger = (
    <button
      type="button"
      aria-label={`Actions pour « ${task.title} »`}
      className="text-muted-foreground hover:text-foreground hover:bg-muted focus-visible:ring-ring inline-flex size-8 items-center justify-center rounded-md transition-colors duration-150 focus-visible:ring-2 focus-visible:outline-none"
    >
      <MoreHorizontal aria-hidden className="size-4" />
    </button>
  );
  if (!mounted) return trigger;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={4}>
        <DropdownMenuItem onSelect={onEdit} className="flex items-center gap-2.5">
          <Pencil aria-hidden className="size-4 opacity-70" />
          Modifier
        </DropdownMenuItem>
        {canDelete && (
          <DropdownMenuItem onSelect={onDelete} className="text-destructive focus:text-destructive flex items-center gap-2.5">
            <Trash2 aria-hidden className="size-4" />
            Supprimer
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * La page des tâches : groupées par urgence (En retard, Aujourd'hui, À venir, Terminées) ; une tâche s'ouvre dans un
 * panneau découpé (Détails, Planning, Équipe, Échanges). Supprimer se rattrape pendant 8 s (« Annuler »).
 * Tout se met à jour en direct quand une indication arrive.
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
  const router = useRouter();
  const { show } = useToast();
  const root = React.useRef<HTMLDivElement>(null);
  const [clock, setClock] = React.useState(() => new Date(now));
  const [selected, setSelected] = React.useState<number | null>(initialSelected);
  const [details, setDetails] = React.useState<Map<number, TaskDetail>>(() => new Map(initialDetail ? [[initialDetail.task.id, initialDetail]] : []));
  const [errors, setErrors] = React.useState<Map<number, string>>(() => new Map());
  const [tab, setTab] = React.useState<PanelTab>('details');
  const [editing, setEditing] = React.useState(false);
  const [hidden, setHidden] = React.useState<Set<number>>(() => new Set());
  const [fullscreen, setFullscreen] = React.useState(false);

  React.useEffect(() => {
    const timer = setInterval(() => setClock(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const load = React.useCallback(async (taskId: number) => {
    const result = await taskDetailAction(taskId);
    if (result.ok) {
      setDetails((map) => new Map(map).set(taskId, result.detail));
      setErrors((map) => { const next = new Map(map); next.delete(taskId); return next; });
    } else {
      setErrors((map) => new Map(map).set(taskId, result.error));
    }
  }, []);

  const visible = tasks.filter((task) => !hidden.has(task.id));
  const current = selected ? visible.find((task) => task.id === selected) ?? null : null;

  React.useEffect(() => {
    if (current && !details.has(current.id)) void load(current.id);
  }, [current, details, load]);

  // La liste a changé (indication reçue, action faite) : la fiche ouverte est relue.
  const firstRender = React.useRef(true);
  React.useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    if (selected) void load(selected);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks]);

  React.useEffect(() => {
    const onEvent = (event: Event) => {
      const taskId = (event as CustomEvent<{ taskId: number | null }>).detail?.taskId;
      if (taskId && taskId === selected) void load(taskId);
    };
    window.addEventListener(TEAM_EVENT, onEvent);
    return () => window.removeEventListener(TEAM_EVENT, onEvent);
  }, [selected, load]);

  React.useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === root.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const setQuery = (taskId: number | null) => {
    const params = new URLSearchParams(window.location.search);
    if (taskId) params.set('tache', String(taskId));
    else params.delete('tache');
    const query = params.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
  };
  const open = (taskId: number, nextTab: PanelTab = 'details', edit = false) => {
    setSelected(taskId);
    setTab(nextTab);
    setEditing(edit);
    setQuery(taskId);
  };
  const close = () => {
    setSelected(null);
    setEditing(false);
    setQuery(null);
  };
  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void root.current?.requestFullscreen?.();
  };

  const unhide = (taskId: number) => setHidden((set) => { const next = new Set(set); next.delete(taskId); return next; });
  const remove = async (task: TaskSummary) => {
    setHidden((set) => new Set(set).add(task.id));
    if (selected === task.id) close();
    const result = await deleteTaskAction(task.id);
    if (result.error) {
      unhide(task.id);
      show({ message: result.error });
      return;
    }
    show({
      message: 'Tâche supprimée.',
      action: {
        label: 'Annuler',
        onClick: () => {
          void restoreTaskAction(task.id).then((restored) => {
            if (restored.error) { show({ message: restored.error }); return; }
            unhide(task.id);
            router.refresh();
          });
        },
      },
    });
    router.refresh();
  };

  const canDelete = (task: TaskSummary) => isOwner || task.createdBy?.id === me;
  const groups = groupTasks(visible, clock);
  const openCount = visible.filter((task) => task.status !== 'terminee').length;

  return (
    <div ref={root} className={cn('bg-background', fullscreen && 'overflow-y-auto p-6 sm:p-10')}>
      <LiveRefresh everyMs={scope === 'equipe' ? 30_000 : undefined} />
      <PageHeader
        title="Tâches"
        description={openCount ? `${openCount} à faire${scope === 'equipe' ? ' dans l’équipe' : ''}.` : 'Rien à faire pour l’instant.'}
      >
        <nav aria-label="Tâches affichées" className="bg-card flex gap-1 rounded-lg border p-1">
          {([['moi', 'Les miennes'], ['equipe', 'Toute l’équipe']] as const).map(([key, text]) => (
            <Link
              key={key}
              href={key === 'moi' ? '/dashboard/taches' : '/dashboard/taches?portee=equipe'}
              aria-current={scope === key ? 'page' : undefined}
              className={cn(
                'rounded-md px-3 py-1 text-sm whitespace-nowrap transition-colors duration-150',
                scope === key ? 'bg-muted text-foreground font-medium' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {text}
            </Link>
          ))}
        </nav>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={toggleFullscreen}
          aria-label={fullscreen ? 'Quitter le plein écran' : 'Plein écran'}
          title={fullscreen ? 'Quitter le plein écran' : 'Plein écran'}
          className="hidden sm:inline-flex"
        >
          {fullscreen ? <Minimize2 /> : <Expand />}
        </Button>
        <NewTaskButton data={newTask} />
      </PageHeader>

      {isOwner && proposals.length > 0 && <TaskProposals proposals={proposals} data={newTask} className="mb-6" />}

      {visible.length === 0 ? (
        <EmptyState
          icon={ListChecks}
          title={scope === 'moi' ? 'Aucune tâche pour vous' : 'Aucune tâche dans l’équipe'}
          action={<NewTaskButton data={newTask} label="Créer une tâche" variant="outline" />}
        >
          La personne choisie la reçoit aussitôt, sur tous ses appareils. Depuis un devis signé, l’IA prépare la liste.
        </EmptyState>
      ) : (
        groups.map((group) => (
          <section key={group.key} aria-labelledby={`groupe-${group.key}`} className="mb-6">
            <h2 id={`groupe-${group.key}`} className="text-muted-foreground mb-2 flex items-center gap-2 px-1 text-sm font-medium">
              {group.label}
              <span className="text-subtle-foreground tabular-nums">{group.tasks.length}</span>
            </h2>
            <ul className="bg-card divide-border-subtle divide-y overflow-hidden rounded-xl border">
              {group.tasks.map((task) => (
                <ListRow
                  key={task.id}
                  id={`tache-${task.id}`}
                  onSelect={() => open(task.id)}
                  title={task.title}
                  meta={rowMeta(task, me)}
                  leading={<DoneToggle taskId={task.id} title={task.title} done={task.status === 'terminee'} />}
                  trailing={task.late && task.status !== 'terminee' ? <Badge variant="warning">Retard</Badge> : undefined}
                  actions={<RowMenu task={task} canDelete={canDelete(task)} onEdit={() => open(task.id, 'details', true)} onDelete={() => void remove(task)} />}
                />
              ))}
            </ul>
          </section>
        ))
      )}

      <TactileSheet
        open={Boolean(current)}
        onOpenChange={(value) => { if (!value) close(); }}
        className="flex w-full max-w-[560px] flex-col"
        aria-describedby={undefined}
      >
        {current && (
          <TaskPanel
            summary={current}
            detail={details.get(current.id) ?? null}
            error={errors.get(current.id) ?? null}
            tab={tab}
            setTab={setTab}
            editing={editing}
            setEditing={setEditing}
            members={members}
            me={me}
            isOwner={isOwner}
            clock={clock}
            canDelete={canDelete(current)}
            reload={() => load(current.id)}
            onDelete={() => void remove(current)}
          />
        )}
      </TactileSheet>
    </div>
  );
}

function TaskPanel({ summary, detail, error, tab, setTab, editing, setEditing, members, me, isOwner, clock, canDelete, reload, onDelete }: {
  summary: TaskSummary;
  detail: TaskDetail | null;
  error: string | null;
  tab: PanelTab;
  setTab: (tab: PanelTab) => void;
  editing: boolean;
  setEditing: (editing: boolean) => void;
  members: MemberOption[];
  me: number;
  isOwner: boolean;
  clock: Date;
  canDelete: boolean;
  reload: () => void;
  onDelete: () => void;
}) {
  // La fiche relue fait foi ; en attendant, la ligne de la liste suffit pour tout ce qui ne dépend pas du client ou du fil.
  const task = detail?.task ?? summary;
  const state = taskState(task);
  // Mêmes droits que le service : la personne qui réalise, celle qui a envoyé la tâche, les propriétaires.
  const canEdit = isOwner || task.assignee?.id === me || task.createdBy?.id === me;
  const canAssign = isOwner || task.createdBy?.id === me;
  const tabs: { key: PanelTab; label: string }[] = [
    { key: 'details', label: 'Détails' },
    { key: 'planning', label: 'Planning' },
    { key: 'equipe', label: 'Équipe' },
    { key: 'echanges', label: detail?.feedback.length ? `Échanges (${detail.feedback.length})` : 'Échanges' },
  ];
  const waiting = error
    ? <p role="alert" className="text-destructive text-sm">{error}</p>
    : <p role="status" className="text-muted-foreground flex items-center gap-2 text-sm"><Loader2 aria-hidden className="size-4 animate-spin motion-reduce:animate-none" /> Chargement…</p>;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b px-6 pt-6 pr-14">
        <DialogPrimitive.Title className="text-xl leading-tight font-semibold break-words">{task.title}</DialogPrimitive.Title>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <Badge variant={state.variant}>{state.label}</Badge>
          {task.lead && (
            <Link href={`/dashboard/demandes/${task.lead.id}`} className="text-muted-foreground underline-offset-4 hover:underline">
              {task.lead.coupleName}
            </Link>
          )}
        </div>
        <div role="tablist" aria-label="Fiche de la tâche" className="mt-4 flex gap-5 overflow-x-auto [scrollbar-width:none]">
          {tabs.map((entry) => (
            <button
              key={entry.key}
              type="button"
              role="tab"
              aria-selected={tab === entry.key}
              onClick={() => { setTab(entry.key); if (entry.key !== 'details') setEditing(false); }}
              className={cn(
                '-mb-px border-b-2 pb-2.5 text-sm whitespace-nowrap transition-colors duration-150',
                tab === entry.key ? 'border-foreground text-foreground font-medium' : 'text-muted-foreground hover:text-foreground border-transparent',
              )}
            >
              {entry.label}
            </button>
          ))}
        </div>
      </div>

      <div role="tabpanel" aria-label={tabs.find((entry) => entry.key === tab)?.label} className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
        {tab === 'details' && (editing && canEdit ? (
          <TaskEditForm task={task} members={members} canAssign={canAssign} onDone={() => { setEditing(false); reload(); }} onCancel={() => setEditing(false)} />
        ) : (
          <div className="space-y-6">
            {task.description
              ? <p className="text-sm whitespace-pre-wrap">{task.description}</p>
              : <p className="text-muted-foreground text-sm">Pas de description.</p>}
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <div><dt className="text-muted-foreground text-xs">À terminer pour</dt><dd className="mt-0.5">{task.deadlineAt ? moment(task.deadlineAt) : 'Pas d’échéance'}</dd></div>
              <div><dt className="text-muted-foreground text-xs">Temps prévu</dt><dd className="mt-0.5">{task.durationMinutes ? formatDuration(task.durationMinutes) : 'À indiquer'}</dd></div>
            </dl>
            {detail ? (
              <>
                <section aria-label="Client" className="space-y-2"><h3 className="text-sm font-medium">Client</h3><TaskClientPanel client={detail.client} /></section>
                <section aria-label="Devis" className="space-y-2"><h3 className="text-sm font-medium">Devis</h3><TaskQuotePanel quote={detail.quote} /></section>
              </>
            ) : waiting}
          </div>
        ))}

        {tab === 'planning' && (
          <PlanningView task={task} clock={clock} canEdit={canEdit} reload={reload} />
        )}

        {tab === 'equipe' && (
          <div className="space-y-6">
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <div><dt className="text-muted-foreground text-xs">Réalisée par</dt><dd className="mt-0.5">{task.assignee ? (task.assignee.id === me ? 'Vous' : task.assignee.name) : 'Personne pour l’instant'}</dd></div>
              <div><dt className="text-muted-foreground text-xs">Envoyée par</dt><dd className="mt-0.5">{task.createdBy ? (task.createdBy.id === me ? 'Vous' : task.createdBy.name) : 'Inconnu'}</dd></div>
            </dl>
            {canAssign && task.status !== 'terminee' && <AssignForm taskId={task.id} assigneeId={task.assignee?.id ?? null} members={members} onDone={reload} />}
          </div>
        )}

        {tab === 'echanges' && (detail ? <TaskThread taskId={task.id} feedback={detail.feedback} me={me} onSent={reload} /> : waiting)}
      </div>

      {canEdit && (
        <div className="flex flex-wrap items-center gap-3 border-t px-6 py-4">
          <DoneButton taskId={task.id} done={task.status === 'terminee'} onDone={reload} />
          {!(tab === 'details' && editing) && (
            <Button type="button" variant="outline" size="sm" onClick={() => { setTab('details'); setEditing(true); }}>
              <Pencil /> Modifier
            </Button>
          )}
          {canDelete && (
            <Button type="button" variant="ghost" size="sm" onClick={onDelete} className="text-destructive hover:text-destructive ml-auto">
              <Trash2 /> Supprimer
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function PlanningView({ task, clock, canEdit, reload }: { task: TaskSummary; clock: Date; canEdit: boolean; reload: () => void }) {
  const left = remainingMinutes(task, clock);
  const progress = left !== null && task.durationMinutes ? Math.min(100, Math.max(0, 100 - (left / task.durationMinutes) * 100)) : null;
  return (
    <div className="space-y-6">
      {task.scheduledStart && task.scheduledEnd ? (
        <div className="bg-card rounded-xl border p-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <CalendarClock aria-hidden className="text-muted-foreground size-4" />
            <p className="font-medium first-letter:uppercase">{formatSlot(new Date(task.scheduledStart), new Date(task.scheduledEnd))}</p>
          </div>
          {task.durationMinutes && <p className="text-muted-foreground mt-1 text-sm">{formatDuration(task.durationMinutes)}, marge comprise</p>}
          {progress !== null && left !== null && (
            <div className="mt-3 space-y-1.5">
              <div className="bg-muted h-1.5 overflow-hidden rounded-full"><div className="bg-foreground/70 h-full rounded-full" style={{ width: `${progress}%` }} /></div>
              <p className="text-muted-foreground text-xs">Reste {formatDuration(left)} sur le créneau prévu.</p>
            </div>
          )}
        </div>
      ) : (
        <p className="text-muted-foreground text-sm">Pas encore sur le planning : indiquez le temps nécessaire, la tâche se place d’elle-même.</p>
      )}
      {canEdit && task.status !== 'terminee' && (
        <div className="space-y-5">
          <DurationForm taskId={task.id} title={task.title} current={task.durationMinutes} onDone={reload} />
          {task.durationMinutes ? <RescheduleForm taskId={task.id} start={task.scheduledStart} onDone={reload} /> : null}
        </div>
      )}
    </div>
  );
}

function TaskEditForm({ task, members, canAssign, onDone, onCancel }: {
  task: TaskSummary;
  members: MemberOption[];
  canAssign: boolean;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [state, action] = useActionState<ProductionState, FormData>(updateTaskAction, {});
  useAfter(state, onDone);
  const done = task.status === 'terminee';
  const field = (name: string) => `${name}-${task.id}`;
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="taskId" value={task.id} />
      <div className="space-y-1.5">
        <Label htmlFor={field('titre')}>Titre</Label>
        <Input id={field('titre')} name="title" defaultValue={task.title} required maxLength={200} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={field('description')}>Description</Label>
        <Textarea id={field('description')} name="description" defaultValue={task.description ?? ''} rows={4} maxLength={4000} placeholder="Quantités, précisions, allergies…" />
      </div>
      {done ? (
        <p className="text-muted-foreground text-sm">Rouvrez la tâche pour changer sa date, sa durée ou la personne.</p>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={field('echeance')}>À terminer pour le</Label>
              <Input id={field('echeance')} type="datetime-local" name="deadline" defaultValue={localInput(task.deadlineAt)} step={900} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={field('duree')}>Durée, marge comprise</Label>
              <Input id={field('duree')} name="duration" defaultValue={durationInput(task.durationMinutes)} placeholder="ex. 2 h 30" autoComplete="off" />
            </div>
          </div>
          {canAssign && (
            <div className="space-y-1.5">
              <Label htmlFor={field('personne')}>Personne</Label>
              <Select id={field('personne')} name="assigneeId" defaultValue={task.assignee?.id ?? ''}>
                <option value="">Personne pour l’instant</option>
                {members.map((member) => <option key={member.userId} value={member.userId}>{member.name}{member.job ? `, ${member.job}` : ''}</option>)}
              </Select>
            </div>
          )}
        </>
      )}
      <ActionNotice state={state} />
      <div className="flex flex-wrap gap-2">
        <SubmitButton size="sm">Enregistrer</SubmitButton>
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>Annuler</Button>
      </div>
    </form>
  );
}
