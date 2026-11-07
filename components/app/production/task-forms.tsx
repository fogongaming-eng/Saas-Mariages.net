'use client';

import * as React from 'react';
import { useActionState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Clock, MoveRight, RotateCcw, Send, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { SubmitButton } from '@/components/submit-button';
import {
  addFeedbackAction, assignTaskAction, createProductionTaskAction, rescheduleAction, setDoneAction, setDurationAction,
  type ProductionState,
} from '@/app/(app)/dashboard/taches/production-actions';
import { TEAM_EVENT, announce } from '@/components/app/team-flux';

export type MemberOption = { userId: number; name: string; job: string | null };
export type LeadOption = { id: number; coupleName: string; weddingDate: string | null };

/** Message d'une action : réussite, avertissement (retard, chevauchement) ou erreur. */
export function ActionNotice({ state, className }: { state: ProductionState; className?: string }) {
  return (
    <div aria-live="polite" className={className}>
      {state.error && <p role="alert" className="text-destructive text-sm">{state.error}</p>}
      {state.warning && <p role="status" className="text-warning text-sm">{state.warning}</p>}
      {state.success && <p role="status" className="text-success text-sm">{state.success}</p>}
    </div>
  );
}

/** Après une action réussie, la page se met à jour (et la fiche ouverte la relit). */
function useAfter(state: ProductionState, then?: () => void) {
  const router = useRouter();
  const done = React.useRef(state);
  React.useEffect(() => {
    if (state === done.current) return;
    done.current = state;
    if (!state.error) {
      router.refresh();
      then?.();
    }
  }, [state, router, then]);
}

/** « Combien de temps ? » : la personne qui réalise écrit son temps (marge comprise), la tâche se place d'elle-même. */
export function DurationForm({ taskId, title, current, onDone }: { taskId: number; title?: string; current?: number | null; onDone?: () => void }) {
  // La réponse du serveur emporte la page à jour : la tâche quitte « Temps à indiquer » (et ce formulaire avec elle)
  // pour le planning. La confirmation est donc annoncée en bulle dès la réponse, avant que le formulaire ne disparaisse.
  const [state, action] = useActionState<ProductionState, FormData>(async (previous, formData) => {
    const result = await setDurationAction(previous, formData);
    const message = result.success ?? result.warning;
    if (message) announce(title ?? 'Tâche planifiée', message);
    return result;
  }, {});
  useAfter(state, onDone);
  const hours = current ? `${Math.floor(current / 60)} h ${String(current % 60).padStart(2, '0')}` : '';
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="taskId" value={taskId} />
      <Label htmlFor={`duree-${taskId}`} className="text-xs">Temps nécessaire, marge comprise</Label>
      <div className="flex gap-2">
        <Input id={`duree-${taskId}`} name="duration" defaultValue={hours} placeholder="ex. 2 h 30" inputMode="text" autoComplete="off" className="h-9 max-w-36" required />
        <SubmitButton size="sm"><Clock /> {current ? 'Replanifier' : 'Planifier'}</SubmitButton>
      </div>
      <ActionNotice state={state} />
    </form>
  );
}

const localInput = (iso: string | null) => {
  if (!iso) return '';
  const parts = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
  return parts.replace(' ', 'T');
};

/** Réorganiser : la tâche part du jour et de l'heure choisis. */
export function RescheduleForm({ taskId, start, onDone }: { taskId: number; start: string | null; onDone?: () => void }) {
  const [state, action] = useActionState<ProductionState, FormData>(rescheduleAction, {});
  useAfter(state, onDone);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="taskId" value={taskId} />
      <Label htmlFor={`depart-${taskId}`} className="text-xs">Commencer le</Label>
      <div className="flex flex-wrap gap-2">
        <Input id={`depart-${taskId}`} type="datetime-local" name="start" defaultValue={localInput(start)} step={900} className="h-9 w-auto" required />
        <SubmitButton size="sm" variant="outline"><MoveRight /> Déplacer</SubmitButton>
      </div>
      <ActionNotice state={state} />
    </form>
  );
}

export function DoneButton({ taskId, done, onDone }: { taskId: number; done: boolean; onDone?: () => void }) {
  const [state, action] = useActionState<ProductionState, FormData>(setDoneAction, {});
  useAfter(state, onDone);
  return (
    <form action={action}>
      <input type="hidden" name="taskId" value={taskId} />
      <input type="hidden" name="done" value={done ? 'false' : 'true'} />
      <SubmitButton size="sm" variant={done ? 'outline' : 'default'}>{done ? <><RotateCcw /> Rouvrir</> : <><Check /> Terminé</>}</SubmitButton>
      <ActionNotice state={state} className="mt-1" />
    </form>
  );
}

/** Un retour (erreur, question…) : affiché chez la personne qui a envoyé la tâche. */
export function FeedbackForm({ taskId, onDone }: { taskId: number; onDone?: () => void }) {
  const [state, action] = useActionState<ProductionState, FormData>(addFeedbackAction, {});
  const form = React.useRef<HTMLFormElement>(null);
  useAfter(state, React.useCallback(() => { form.current?.reset(); onDone?.(); }, [onDone]));
  return (
    <form ref={form} action={action} className="space-y-2">
      <input type="hidden" name="taskId" value={taskId} />
      <Label htmlFor={`retour-${taskId}`} className="text-xs">Faire un retour</Label>
      <Textarea id={`retour-${taskId}`} name="body" rows={2} maxLength={2000} placeholder="Une erreur dans le devis, une quantité à confirmer…" required />
      <SubmitButton size="sm" variant="outline"><Send /> Envoyer le retour</SubmitButton>
      <ActionNotice state={state} />
    </form>
  );
}

export function AssignForm({ taskId, assigneeId, members, onDone }: { taskId: number; assigneeId: number | null; members: MemberOption[]; onDone?: () => void }) {
  const [state, action] = useActionState<ProductionState, FormData>(assignTaskAction, {});
  useAfter(state, onDone);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="taskId" value={taskId} />
      <Label htmlFor={`confier-${taskId}`} className="text-xs">Confier à</Label>
      <div className="flex flex-wrap gap-2">
        <Select id={`confier-${taskId}`} name="assigneeId" defaultValue={assigneeId ?? ''} className="h-9 w-auto">
          <option value="">Personne pour l’instant</option>
          {members.map((member) => <option key={member.userId} value={member.userId}>{member.name}{member.job ? ` — ${member.job}` : ''}</option>)}
        </Select>
        <SubmitButton size="sm" variant="outline"><UserRound /> Confier</SubmitButton>
      </div>
      <ActionNotice state={state} />
    </form>
  );
}

/** Nouvelle tâche envoyée à un membre de l'équipe (la coordination). */
export function NewTaskForm({ members, leads, me }: { members: MemberOption[]; leads: LeadOption[]; me: number }) {
  const [state, action] = useActionState<ProductionState, FormData>(createProductionTaskAction, {});
  const form = React.useRef<HTMLFormElement>(null);
  useAfter(state, React.useCallback(() => form.current?.reset(), []));
  const cooks = [...members].sort((a, b) => Number(Boolean(b.job)) - Number(Boolean(a.job)));
  return (
    <form ref={form} action={action} className="grid gap-4 md:grid-cols-2">
      <div className="space-y-1.5 md:col-span-2">
        <Label htmlFor="nouvelle-titre">Tâche</Label>
        <Input id="nouvelle-titre" name="title" maxLength={200} required placeholder="ex. Foie gras mi-cuit, 110 parts" />
      </div>
      <div className="space-y-1.5 md:col-span-2">
        <Label htmlFor="nouvelle-description">Description</Label>
        <Textarea id="nouvelle-description" name="description" rows={2} maxLength={4000} placeholder="Précisions, quantités, allergies…" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="nouvelle-pour">Confier à</Label>
        <Select id="nouvelle-pour" name="assigneeId" defaultValue={cooks.find((member) => member.userId !== me)?.userId ?? me}>
          {cooks.map((member) => <option key={member.userId} value={member.userId}>{member.name}{member.userId === me ? ' (vous)' : ''}{member.job ? ` — ${member.job}` : ''}</option>)}
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="nouvelle-client">Pour le couple</Label>
        <Select id="nouvelle-client" name="leadId" defaultValue="">
          <option value="">Aucun</option>
          {leads.map((lead) => <option key={lead.id} value={lead.id}>{lead.coupleName}{lead.weddingDate ? ` — ${lead.weddingDate.split('-').reverse().join('/')}` : ''}</option>)}
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="nouvelle-echeance">À terminer pour</Label>
        <Input id="nouvelle-echeance" type="datetime-local" name="deadline" step={900} />
        <p className="text-muted-foreground text-xs">Vide : le jour du mariage à midi.</p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="nouvelle-duree">Temps (si vous le connaissez)</Label>
        <Input id="nouvelle-duree" name="duration" placeholder="Sinon, la personne l’indiquera" />
      </div>
      <div className="flex flex-wrap items-center gap-3 md:col-span-2">
        <SubmitButton><Send /> Envoyer la tâche</SubmitButton>
        <ActionNotice state={state} />
      </div>
    </form>
  );
}

/** La page se met à jour d'elle-même quand une indication arrive (et, sur la vue d'équipe, régulièrement). */
export function LiveRefresh({ everyMs }: { everyMs?: number }) {
  const router = useRouter();
  React.useEffect(() => {
    let pending: ReturnType<typeof setTimeout> | null = null;
    const refresh = () => {
      if (pending) return;
      pending = setTimeout(() => { pending = null; router.refresh(); }, 400);
    };
    window.addEventListener(TEAM_EVENT, refresh);
    const timer = everyMs ? setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, everyMs) : null;
    return () => {
      window.removeEventListener(TEAM_EVENT, refresh);
      if (timer) clearInterval(timer);
      if (pending) clearTimeout(pending);
    };
  }, [router, everyMs]);
  return null;
}

export function OpenTaskButton({ taskId, label = 'Ouvrir' }: { taskId: number; label?: string }) {
  const router = useRouter();
  return <Button type="button" size="sm" variant="ghost" onClick={() => router.push(`/dashboard/taches?tache=${taskId}`, { scroll: false })}>{label}</Button>;
}
