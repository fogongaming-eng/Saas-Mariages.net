'use client';

import * as React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { CalendarClock, Loader2, MapPin, Phone, Mail, Users } from 'lucide-react';
import {
  TactileDialog, TactileDialogContent, TactileDialogDescription, TactileDialogHeader, TactileDialogTitle,
} from '@/components/ui/tactile-dialog';
import { Badge } from '@/components/ui/badge';
import { taskDetailAction } from '@/app/(app)/dashboard/taches/production-actions';
import { AssignForm, DoneButton, DurationForm, FeedbackForm, RescheduleForm, type MemberOption } from '@/components/app/production/task-forms';
import { TEAM_EVENT } from '@/components/app/team-flux';
import type { TaskDetail } from '@/lib/production/service';
import { formatDuration, formatSlot } from '@/lib/production/time';
import { taskState } from '@/lib/production/labels';
import { cn } from '@/lib/utils';

type Tab = 'tache' | 'client' | 'devis';
const TABS: { key: Tab; label: string }[] = [{ key: 'tache', label: 'Tâche' }, { key: 'client', label: 'Client' }, { key: 'devis', label: 'Devis' }];
const euros = (cents: number) => (cents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
const day = (value: string | null) => value ? new Date(`${value}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' }) : null;
const moment = (value: string) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(value));


/**
 * Fiche d'une tâche, ouverte par « ?tache= » (depuis une liste, l'agenda ou une indication) : la tâche et ses
 * actions, le client, le devis. Elle se relit quand une indication la concernant arrive.
 */
export function TaskDialog({ members, me, isOwner }: { members: MemberOption[]; me: number; isOwner: boolean }) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const taskId = Number(params.get('tache')) || null;
  const [detail, setDetail] = React.useState<TaskDetail | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [tab, setTab] = React.useState<Tab>('tache');

  const load = React.useCallback(async () => {
    if (!taskId) return;
    const result = await taskDetailAction(taskId);
    if (result.ok) {
      setDetail(result.detail);
      setError(null);
    } else {
      setError(result.error);
    }
  }, [taskId]);

  React.useEffect(() => {
    setDetail(null);
    setError(null);
    setTab('tache');
    void load();
  }, [load]);

  React.useEffect(() => {
    const onEvent = (event: Event) => {
      if ((event as CustomEvent<{ taskId: number | null }>).detail?.taskId === taskId) void load();
    };
    window.addEventListener(TEAM_EVENT, onEvent);
    return () => window.removeEventListener(TEAM_EVENT, onEvent);
  }, [taskId, load]);

  const close = () => {
    const next = new URLSearchParams(params.toString());
    next.delete('tache');
    router.replace(next.size ? `${pathname}?${next.toString()}` : pathname, { scroll: false });
  };

  const task = detail?.task;
  // Mêmes droits que le service : la personne qui réalise, celle qui a envoyé la tâche, les propriétaires.
  const canEdit = Boolean(task && (isOwner || task.assignee?.id === me || task.createdBy?.id === me));
  const state = task ? taskState(task) : null;

  return (
    <TactileDialog open={taskId !== null} onOpenChange={(open) => { if (!open) close(); }}>
      <TactileDialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-2xl space-y-4 overflow-y-auto p-4 sm:p-6">
        {!detail ? (
          <>
            <TactileDialogHeader className="sr-only"><TactileDialogTitle>Tâche</TactileDialogTitle><TactileDialogDescription>Chargement de la tâche</TactileDialogDescription></TactileDialogHeader>
            {error ? <p role="alert" className="text-destructive text-sm">{error}</p> : <p role="status" className="text-muted-foreground flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin" /> Chargement…</p>}
          </>
        ) : (
          <>
            <TactileDialogHeader className="pr-8 text-left">
              <TactileDialogTitle className="text-lg leading-snug break-words">{task!.title}</TactileDialogTitle>
              <TactileDialogDescription className="flex flex-wrap items-center gap-2 text-left">
                {state && <Badge variant={state.variant}>{state.label}</Badge>}
                <span>{task!.assignee ? `Pour ${task!.assignee.id === me ? 'vous' : task!.assignee.name}` : 'Pas encore confiée'}</span>
                {task!.createdBy && <span>· envoyée par {task!.createdBy.id === me ? 'vous' : task!.createdBy.name}</span>}
              </TactileDialogDescription>
            </TactileDialogHeader>

            <div role="tablist" aria-label="Fiche de la tâche" className="bg-muted/50 inline-flex rounded-lg p-1">
              {TABS.map((entry) => (
                <button
                  key={entry.key}
                  type="button"
                  role="tab"
                  aria-selected={tab === entry.key}
                  onClick={() => setTab(entry.key)}
                  className={cn('rounded-md px-3 py-1.5 text-sm transition', tab === entry.key ? 'bg-background font-medium shadow-sm' : 'text-muted-foreground hover:text-foreground')}
                >
                  {entry.label}
                </button>
              ))}
            </div>

            {tab === 'tache' && (
              <div role="tabpanel" aria-label="Tâche" className="space-y-5">
                {task!.description && <p className="text-sm whitespace-pre-wrap">{task!.description}</p>}
                <dl className="grid gap-3 text-sm sm:grid-cols-2">
                  <div><dt className="text-muted-foreground text-xs">Temps prévu</dt><dd>{task!.durationMinutes ? formatDuration(task!.durationMinutes) : 'À indiquer'}</dd></div>
                  <div><dt className="text-muted-foreground text-xs">À terminer pour</dt><dd>{task!.deadlineAt ? moment(task!.deadlineAt) : 'Pas d’échéance'}</dd></div>
                  <div className="sm:col-span-2"><dt className="text-muted-foreground text-xs">Sur le planning</dt><dd className="flex items-center gap-1.5"><CalendarClock className="size-4 shrink-0" aria-hidden />{task!.scheduledStart && task!.scheduledEnd ? formatSlot(new Date(task!.scheduledStart), new Date(task!.scheduledEnd)) : 'Se placera dès que le temps sera indiqué'}</dd></div>
                </dl>
                {canEdit && task!.status !== 'terminee' && (
                  <div className="grid gap-4 rounded-xl border p-4 sm:grid-cols-2">
                    <DurationForm taskId={task!.id} title={task!.title} current={task!.durationMinutes} onDone={load} />
                    {task!.durationMinutes ? <RescheduleForm taskId={task!.id} start={task!.scheduledStart} onDone={load} /> : null}
                    {(task!.createdBy?.id === me || isOwner) && <AssignForm taskId={task!.id} assigneeId={task!.assignee?.id ?? null} members={members} onDone={load} />}
                  </div>
                )}
                {canEdit && <DoneButton taskId={task!.id} done={task!.status === 'terminee'} onDone={load} />}
                <section aria-label="Retours" className="space-y-3">
                  <h3 className="text-sm font-semibold">Retours</h3>
                  {detail.feedback.length === 0
                    ? <p className="text-muted-foreground text-sm">Aucun retour pour l’instant.</p>
                    : (
                      <ul className="space-y-2">
                        {detail.feedback.map((row) => (
                          <li key={row.id} className={cn('rounded-lg px-3 py-2 text-sm', row.authorId === me ? 'bg-primary/10 ml-6' : 'bg-muted mr-6')}>
                            <p className="text-muted-foreground text-xs">{row.authorId === me ? 'Vous' : row.author} · {moment(row.createdAt)}</p>
                            <p className="whitespace-pre-wrap">{row.body}</p>
                          </li>
                        ))}
                      </ul>
                    )}
                  <FeedbackForm taskId={task!.id} onDone={load} />
                </section>
              </div>
            )}

            {tab === 'client' && (
              <div role="tabpanel" aria-label="Client" className="space-y-3 text-sm">
                {!detail.client ? <p className="text-muted-foreground">Cette tâche n’est rattachée à aucun couple.</p> : (
                  <>
                    <p className="text-base font-semibold">{detail.client.coupleName}</p>
                    <ul className="space-y-1.5">
                      {detail.client.weddingDate && <li className="flex items-center gap-2"><CalendarClock className="size-4" aria-hidden />Mariage le {day(detail.client.weddingDate)}</li>}
                      {detail.client.location && <li className="flex items-center gap-2"><MapPin className="size-4" aria-hidden />{detail.client.location}</li>}
                      {detail.client.guests && <li className="flex items-center gap-2"><Users className="size-4" aria-hidden />{detail.client.guests} invités</li>}
                      {detail.client.phone && <li className="flex items-center gap-2"><Phone className="size-4" aria-hidden /><a href={`tel:${detail.client.phone}`} className="underline-offset-4 hover:underline">{detail.client.phone}</a></li>}
                      {detail.client.email && <li className="flex items-center gap-2"><Mail className="size-4" aria-hidden /><span className="break-all">{detail.client.email}</span></li>}
                    </ul>
                    {detail.client.message && <div><p className="text-muted-foreground text-xs">Leur demande</p><p className="whitespace-pre-wrap">{detail.client.message}</p></div>}
                    {detail.client.notes && <div><p className="text-muted-foreground text-xs">Notes</p><p className="whitespace-pre-wrap">{detail.client.notes}</p></div>}
                  </>
                )}
              </div>
            )}

            {tab === 'devis' && (
              <div role="tabpanel" aria-label="Devis" className="space-y-3 text-sm">
                {!detail.quote ? <p className="text-muted-foreground">Aucun devis rattaché à cette tâche.</p> : (
                  <>
                    <p className="flex flex-wrap items-center gap-2"><span className="font-semibold">Devis n° {detail.quote.id}</span><Badge variant={detail.quote.status === 'SIGNÉ' ? 'success' : 'muted'}>{detail.quote.status === 'SIGNÉ' ? 'Signé' : detail.quote.status.toLowerCase()}</Badge></p>
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[20rem] text-left text-sm">
                        <thead className="text-muted-foreground text-xs"><tr><th className="py-1 pr-2 font-medium">Ligne</th><th className="py-1 pr-2 font-medium">Quantité</th><th className="py-1 text-right font-medium">Montant HT</th></tr></thead>
                        <tbody className="divide-y">
                          {detail.quote.lines.map((line, index) => (
                            <tr key={`${line.priceItemId}-${index}`}><td className="py-1.5 pr-2">{line.name}</td><td className="py-1.5 pr-2 whitespace-nowrap">{line.quantity} {line.unit}</td><td className="py-1.5 text-right whitespace-nowrap">{euros(line.quantity * line.unitPriceCents)}</td></tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <p className="text-right">Total TTC : <span className="font-semibold">{euros(detail.quote.totalCents)}</span></p>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </TactileDialogContent>
    </TactileDialog>
  );
}
