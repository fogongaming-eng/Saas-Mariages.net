'use client';

import { useActionState } from 'react';
import { Check, CircleAlert } from 'lucide-react';
import { SubmitButton } from '@/components/submit-button';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { createTaskAction, updateTaskStatusAction, type TaskActionState } from '@/app/(app)/dashboard/taches/actions';

type TaskOption = { id: number; title: string; status: 'a_faire' | 'en_cours' | 'terminee' };
const statusLabels = { a_faire: 'À faire', en_cours: 'En cours', terminee: 'Terminée' } as const;

function Notice({ state }: { state: TaskActionState }) {
  return <div aria-live="polite" className="text-xs">{state.error && <p role="alert" className="text-destructive">{state.error}</p>}{state.success && <p role="status" className="text-success">{state.success}</p>}</div>;
}

export function CreateTaskForm({ tasks }: { tasks: TaskOption[] }) {
  const [state, action] = useActionState(createTaskAction, {});
  const parents = tasks.filter((task) => task.status !== 'terminee');
  const prerequisites = tasks.filter((task) => task.status !== 'terminee');

  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-3 md:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor="task-title">Tâche</Label><Input id="task-title" name="title" maxLength={200} required placeholder="Confirmer le lieu avec le couple" /></div>
        <div className="space-y-1.5"><Label htmlFor="task-date">Échéance</Label><Input id="task-date" name="dueDate" type="date" /></div>
      </div>
      <div className="space-y-1.5"><Label htmlFor="task-description">Détails</Label><textarea id="task-description" name="description" maxLength={4000} rows={3} className="border-input w-full min-w-0 rounded-md border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" /></div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor="task-parent">Sous-tâche de</Label><select id="task-parent" name="parentId" defaultValue="" className="border-input h-10 w-full min-w-0 rounded-md border bg-background px-3 text-sm"><option value="">Aucune, tâche principale</option>{parents.map((task) => <option key={task.id} value={task.id}>{task.title}</option>)}</select></div>
        <fieldset className="space-y-1.5"><legend className="text-sm font-medium">À faire après</legend>{prerequisites.length ? <div className="max-h-36 space-y-2 overflow-y-auto rounded-md border p-3">{prerequisites.map((task) => <label key={task.id} className="flex min-w-0 items-start gap-2 text-sm"><input type="checkbox" name="dependencyId" value={task.id} className="mt-1 accent-primary" /><span className="min-w-0 break-words">{task.title}</span></label>)}</div> : <p className="text-muted-foreground rounded-md border border-dashed px-3 py-2 text-sm">Aucune tâche prérequise.</p>}</fieldset>
      </div>
      <Notice state={state} />
      <SubmitButton><Check /> Créer la tâche</SubmitButton>
    </form>
  );
}

export function TaskStatusForm({ taskId, status, blockedBy }: { taskId: number; status: TaskOption['status']; blockedBy: TaskOption[] }) {
  const [state, action] = useActionState(updateTaskStatusAction, {});
  return (
    <form action={action} className="flex min-w-0 flex-wrap items-center gap-2">
      <input type="hidden" name="taskId" value={taskId} />
      <select name="status" defaultValue={status} aria-label="Statut de la tâche" className="border-input h-9 min-w-28 rounded-md border bg-background px-2 text-sm">
        {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
      <SubmitButton size="sm" variant="outline">Enregistrer</SubmitButton>
      {blockedBy.length > 0 && <span className="text-warning flex items-center gap-1 text-xs"><CircleAlert size={14} />Attend : {blockedBy.map((task) => task.title).join(', ')}</span>}
      <Notice state={state} />
    </form>
  );
}
