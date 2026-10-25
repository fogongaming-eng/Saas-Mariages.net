import type { Metadata } from 'next';
import { ListChecks } from 'lucide-react';
import { PageHeader } from '@/components/app/page-header';
import { CreateTaskForm, TaskStatusForm } from '@/components/app/work-task-controls';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { db } from '@/lib/db/drizzle';
import { listWorkTasks } from '@/lib/tasks/service';
import { requireTeam } from '@/lib/team';

export const metadata: Metadata = { title: 'Tâches' };
export const dynamic = 'force-dynamic';

const statusLabels = { a_faire: 'À faire', en_cours: 'En cours', terminee: 'Terminée' } as const;

export default async function TasksPage() {
  const { team } = await requireTeam();
  const tasks = await listWorkTasks(db as never, team.id);
  const options = tasks.map(({ id, title, status }) => ({ id, title, status }));
  const children = new Map<number | null, typeof tasks>();
  for (const task of tasks) children.set(task.parentId, [...(children.get(task.parentId) ?? []), task]);
  const openCount = tasks.filter((task) => task.status !== 'terminee').length;

  function renderTask(task: (typeof tasks)[number], depth = 0): React.ReactNode {
    const blockedBy = task.dependencies.filter((dependency) => dependency.status !== 'terminee');
    const subtasks = children.get(task.id) ?? [];
    return (
      <li key={task.id} className="space-y-2">
        <div className="grid min-w-0 gap-3 rounded-md border px-3 py-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] md:items-center" style={{ marginInlineStart: Math.min(depth * 16, 64) }}>
          <div className="min-w-0 space-y-1">
            <div className="flex min-w-0 flex-wrap items-center gap-2"><p className="min-w-0 break-words text-sm font-medium">{task.title}</p><Badge variant={task.status === 'terminee' ? 'success' : task.status === 'en_cours' ? 'warning' : 'muted'}>{statusLabels[task.status]}</Badge>{subtasks.length > 0 && <span className="text-muted-foreground text-xs">{subtasks.filter((subtask) => subtask.status === 'terminee').length}/{subtasks.length} sous-tâches</span>}</div>
            {task.description && <p className="text-muted-foreground whitespace-pre-wrap text-sm">{task.description}</p>}
            {task.dueDate && <p className="text-muted-foreground text-xs">Échéance : {task.dueDate}</p>}
            {task.dependencies.length > 0 && <p className="text-muted-foreground text-xs">Prérequis : {task.dependencies.map((dependency) => dependency.title).join(', ')}</p>}
          </div>
          <TaskStatusForm taskId={task.id} status={task.status} blockedBy={blockedBy} />
        </div>
        {subtasks.length > 0 && <ul className="space-y-2 border-s ps-3">{subtasks.map((subtask) => renderTask(subtask, depth + 1))}</ul>}
      </li>
    );
  }

  const roots = children.get(null) ?? [];
  return (
    <>
      <PageHeader title="Tâches" description="Organisez le travail en sous-tâches et indiquez les prérequis. Une tâche ne peut être terminée avant ses blocages." />
      <Card>
        <CardHeader><CardTitle>Nouvelle tâche</CardTitle><CardDescription>Ajoutez des étapes détaillées et reliez-les à leurs prérequis.</CardDescription></CardHeader>
        <CardContent><CreateTaskForm tasks={options} /></CardContent>
      </Card>
      <section className="mt-6" aria-labelledby="task-list-title">
        <div className="mb-3 flex items-center gap-2"><ListChecks className="size-5 text-muted-foreground" /><h2 id="task-list-title" className="text-lg font-semibold">Toutes les tâches</h2><span className="text-muted-foreground text-sm">{openCount} en cours ou à faire</span></div>
        {roots.length ? <ul className="space-y-2">{roots.map((task) => renderTask(task))}</ul> : <p className="text-muted-foreground rounded-md border border-dashed px-4 py-8 text-center text-sm">Aucune tâche pour le moment.</p>}
      </section>
    </>
  );
}
