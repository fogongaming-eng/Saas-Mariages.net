'use client';

import { useActionState } from 'react';
import { Check, CircleAlert } from 'lucide-react';
import { SubmitButton } from '@/components/submit-button';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  createTaskAction,
  updateTaskStatusAction,
  type TaskActionState,
} from '@/app/(app)/dashboard/taches/actions';

type TaskOption = { id: number; title: string; status: 'a_faire' | 'en_cours' | 'terminee' };
const statusLabels = { a_faire: 'À faire', en_cours: 'En cours', terminee: 'Terminée' } as const;

function Notice({ state }: { state: TaskActionState }) {
  return (
    <div aria-live="polite" className="text-sm text-muted-foreground">
      {state.error && <p role="alert">{state.error}</p>}
      {state.success && <p role="status">{state.success}</p>}
    </div>
  );
}

export function CreateTaskForm({ tasks }: { tasks: TaskOption[] }) {
  const [state, action] = useActionState(createTaskAction, {});
  const parents = tasks.filter((task) => task.status !== 'terminee');
  const prerequisites = tasks.filter((task) => task.status !== 'terminee');

  return (
    <form action={action} className="space-y-8">
      {/* Title & Due Date */}
      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-3">
          <Label htmlFor="task-title">Tâche</Label>
          <Input
            id="task-title"
            name="title"
            maxLength={200}
            required
            placeholder="Confirmer le lieu avec le couple"
            className="rounded-2xl border border-border bg-card px-5 py-3 text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
        <div className="space-y-3">
          <Label htmlFor="task-date">Échéance</Label>
          <Input
            id="task-date"
            name="dueDate"
            type="date"
            className="rounded-2xl border border-border bg-card px-5 py-3 text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
      </div>

      {/* Description */}
      <div className="space-y-3">
        <Label htmlFor="task-description">Détails</Label>
        <textarea
          id="task-description"
          name="description"
          maxLength={4000}
          rows={3}
          className="rounded-2xl border border-border bg-card w-full px-5 py-3 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>

      {/* Parent & Prerequisites */}
      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-3">
          <Label htmlFor="task-parent">Sous-tâche de</Label>
          <select
            id="task-parent"
            name="parentId"
            defaultValue=""
            className="rounded-2xl border border-border bg-card h-12 px-5 text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="">Aucune, tâche principale</option>
            {parents.map((task) => (
              <option key={task.id} value={task.id}>
                {task.title}
              </option>
            ))}
          </select>
        </div>

        <fieldset className="space-y-3">
          <legend className="text-sm font-medium text-foreground">À faire après</legend>
          {prerequisites.length ? (
            <div className="max-h-36 space-y-2 overflow-y-auto rounded-2xl border border-border bg-muted p-4">
              {prerequisites.map((task) => (
                <label key={task.id} className="flex items-start gap-2 text-sm text-foreground">
                  <input
                    type="checkbox"
                    name="dependencyId"
                    value={task.id}
                    className="mt-1 rounded focus-visible:ring-2 focus-visible:ring-ring"
                  />
                  <span className="break-words">{task.title}</span>
                </label>
              ))}
            </div>
          ) : (
            <p className="rounded-2xl border border-dashed border-border px-5 py-3 text-sm text-muted-foreground">
              Aucune tâche prérequise.
            </p>
          )}
        </fieldset>
      </div>

      <Notice state={state} />
      <SubmitButton className="rounded-2xl">
        <Check className="mr-2 h-4 w-4" /> Créer la tâche
      </SubmitButton>
    </form>
  );
}

export function TaskStatusForm({
  taskId,
  status,
  blockedBy,
}: {
  taskId: number;
  status: TaskOption['status'];
  blockedBy: TaskOption[];
}) {
  const [state, action] = useActionState(updateTaskStatusAction, {});
  return (
    <form action={action} className="flex flex-wrap items-center gap-4">
      <input type="hidden" name="taskId" value={taskId} />
      <select
        name="status"
        defaultValue={status}
        aria-label="Statut de la tâche"
        className="rounded-2xl border border-border bg-card h-10 min-w-28 px-4 text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        {Object.entries(statusLabels).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      <SubmitButton size="sm" variant="outline" className="rounded-2xl">
        Enregistrer
      </SubmitButton>
      {blockedBy.length > 0 && (
        <span className="flex items-center gap-1 text-sm text-muted-foreground">
          <CircleAlert size={14} /> Attend : {blockedBy.map((task) => task.title).join(', ')}
        </span>
      )}
      <Notice state={state} />
    </form>
  );
}
