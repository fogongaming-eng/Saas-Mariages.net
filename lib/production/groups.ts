import type { TaskSummary } from '@/lib/production/service';

export type TaskGroupKey = 'retard' | 'aujourdhui' | 'a_venir' | 'terminees';
export type GroupableTask = Pick<TaskSummary, 'id' | 'status' | 'deadlineAt' | 'scheduledStart' | 'scheduledEnd' | 'doneAt'>;
export type TaskGroup<T> = { key: TaskGroupKey; label: string; tasks: T[] };

const LABELS: Record<TaskGroupKey, string> = { retard: 'En retard', aujourdhui: 'Aujourd’hui', a_venir: 'À venir', terminees: 'Terminées' };
const parisDay = (iso: string | Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date(iso));
const time = (iso: string | null) => (iso ? new Date(iso).getTime() : null);

/** Tri croissant, valeurs absentes en dernier ; à égalité, l'ordre de création. */
function by<T extends GroupableTask>(pick: (task: T) => number | null, direction = 1) {
  return (a: T, b: T) => {
    const x = pick(a);
    const y = pick(b);
    if (x === null || y === null) return x === y ? a.id - b.id : x === null ? 1 : -1;
    return (x - y) * direction || a.id - b.id;
  };
}

/**
 * Les tâches par urgence : En retard (échéance ou créneau passés), Aujourd'hui (créneau qui touche ce jour ou échéance
 * ce jour, heure de Paris), À venir (le reste, sans date en dernier), Terminées (la plus récente d'abord).
 * Les groupes vides ne sont pas rendus.
 */
export function groupTasks<T extends GroupableTask>(tasks: T[], now: Date): TaskGroup<T>[] {
  const today = parisDay(now);
  const buckets: Record<TaskGroupKey, T[]> = { retard: [], aujourdhui: [], a_venir: [], terminees: [] };
  for (const task of tasks) {
    if (task.status === 'terminee') {
      buckets.terminees.push(task);
      continue;
    }
    const deadline = time(task.deadlineAt);
    const end = time(task.scheduledEnd);
    if ((deadline !== null && deadline < now.getTime()) || (end !== null && end < now.getTime())) {
      buckets.retard.push(task);
      continue;
    }
    const slotToday = Boolean(task.scheduledStart && parisDay(task.scheduledStart) <= today && parisDay(task.scheduledEnd ?? task.scheduledStart) >= today);
    const dueToday = Boolean(task.deadlineAt && parisDay(task.deadlineAt) === today);
    (slotToday || dueToday ? buckets.aujourdhui : buckets.a_venir).push(task);
  }
  buckets.retard.sort(by((task) => time(task.deadlineAt) ?? time(task.scheduledEnd)));
  buckets.aujourdhui.sort(by((task) => time(task.scheduledStart) ?? time(task.deadlineAt)));
  buckets.a_venir.sort(by((task) => time(task.scheduledStart) ?? time(task.deadlineAt)));
  buckets.terminees.sort(by((task) => time(task.doneAt), -1));
  return (Object.keys(LABELS) as TaskGroupKey[])
    .filter((key) => buckets[key].length > 0)
    .map((key) => ({ key, label: LABELS[key], tasks: buckets[key] }));
}
