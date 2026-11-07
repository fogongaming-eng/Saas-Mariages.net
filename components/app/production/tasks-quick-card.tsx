import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NewTaskButton, type NewTaskData } from '@/components/app/production/new-task-dialog';
import { TaskProposals } from '@/components/app/production/task-proposals';
import type { TaskProposal } from '@/lib/production/proposals';
import type { TaskSummary } from '@/lib/production/service';
import { GROUP_LABELS, buildTimeline, groupOf } from '@/lib/production/timeline';
import { formatSlot } from '@/lib/production/time';
import { taskState } from '@/lib/production/labels';

/** Accès rapide depuis l'accueil : la tâche du moment, les compteurs, « + Nouvelle tâche » et l'espace des tâches. */
export function TasksQuickCard({ tasks, data, me, now, proposals = [] }: { tasks: TaskSummary[]; data: NewTaskData; me: number; now: Date; proposals?: TaskProposal[] }) {
  const open = tasks.filter((task) => task.status !== 'terminee');
  const { current } = buildTimeline(open, now, me);
  const task = open.find((entry) => entry.id === current) ?? null;
  const late = open.filter((entry) => entry.late).length;
  const toPlan = open.filter((entry) => !entry.durationMinutes).length;
  const state = task ? taskState(task) : null;
  return (
    <section aria-label="Mes tâches" className="bg-card mb-6 rounded-2xl border p-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">Mes tâches</p>
          <p className="text-lg font-semibold">
            {open.length ? `${open.length} à faire` : 'Aucune tâche à faire'}
            {late ? <span className="text-warning"> · {late} en retard</span> : null}
            {toPlan ? <span className="text-muted-foreground font-normal"> · {toPlan} sans temps indiqué</span> : null}
          </p>
        </div>
        <NewTaskButton data={data} size="sm" variant="outline" />
        <Button asChild size="sm"><Link href="/dashboard/agenda/taches">Ouvrir mes tâches <ArrowRight /></Link></Button>
      </div>
      {proposals.length > 0 && <TaskProposals proposals={proposals} data={data} className="mt-4" />}
      {task && state && (
        <Link href={`/dashboard/agenda/taches?tache=${task.id}`} className="hover:bg-muted/60 mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border px-4 py-3 transition-colors">
          <span className="min-w-0 flex-1">
            <span className="text-muted-foreground block text-xs">
              {GROUP_LABELS[groupOf(task, now)]}{task.scheduledStart && task.scheduledEnd ? ` · ${formatSlot(new Date(task.scheduledStart), new Date(task.scheduledEnd))}` : ''}
            </span>
            <span className="block truncate font-medium">{task.title}</span>
            {task.lead && <span className="text-muted-foreground block truncate text-xs">{task.lead.coupleName}</span>}
          </span>
          <Badge variant={state.variant}>{state.label}</Badge>
        </Link>
      )}
    </section>
  );
}
