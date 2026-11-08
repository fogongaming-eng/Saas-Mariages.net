import type { Metadata } from 'next';
import { requireTeam } from '@/lib/team';
import { listTasks, taskDetail, ProductionError } from '@/lib/production/service';
import { newTaskData } from '@/lib/production/new-task-data';
import { taskProposals } from '@/lib/production/proposals';
import { TaskWorkspace } from '@/components/app/production/task-workspace';

export const metadata: Metadata = { title: 'Tâches' };
export const dynamic = 'force-dynamic';

const HISTORY_DAYS = 30;

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ tache?: string; portee?: string; vue?: string }> }) {
  const { user, team, role } = await requireTeam();
  const params = await searchParams;
  // « vue=equipe » : anciens liens (indications, favoris) d'avant le passage par l'Agenda.
  const scope = params.portee === 'equipe' || params.vue === 'equipe' ? 'equipe' : 'moi';
  const now = new Date();
  const [all, data, proposals] = await Promise.all([
    listTasks(team.id, { doneSince: new Date(now.getTime() - HISTORY_DAYS * 86_400_000) }),
    newTaskData(team.id, user.id),
    role === 'owner' ? taskProposals(team.id) : Promise.resolve([]),
  ]);
  // « Les miennes » : celles que je réalise et celles que j'ai envoyées (pour suivre leur avancement).
  const tasks = scope === 'equipe' ? all : all.filter((task) => task.assignee?.id === user.id || task.createdBy?.id === user.id);
  const asked = Number(params.tache);
  // Le panneau ne s'ouvre que sur demande (lien d'une indication, d'une recherche) ; une tâche supprimée n'ouvre rien.
  const selected = Number.isInteger(asked) && tasks.some((task) => task.id === asked) ? asked : null;
  let detail = null;
  if (selected) {
    try {
      detail = await taskDetail(team.id, selected);
    } catch (error) {
      if (!(error instanceof ProductionError)) throw error;
    }
  }
  return (
    <TaskWorkspace
      tasks={tasks}
      initialDetail={detail}
      initialSelected={selected}
      members={data.members}
      me={user.id}
      isOwner={role === 'owner'}
      scope={scope}
      newTask={data}
      now={now.toISOString()}
      proposals={proposals}
    />
  );
}
