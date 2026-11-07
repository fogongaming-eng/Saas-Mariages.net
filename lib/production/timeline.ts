// Historique des tâches (pur, testé seul) : dans l'ordre du temps, les tâches faites en haut, puis celles en cours, celles
// dont le temps reste à indiquer, et celles à venir. La tâche « actuelle » est celle qu'on travaille maintenant.

export type TimelineGroup = 'faite' | 'en_cours' | 'a_planifier' | 'a_venir';

export type TimelineTask = {
  id: number;
  status: 'a_faire' | 'en_cours' | 'terminee';
  scheduledStart: string | null;
  scheduledEnd: string | null;
  deadlineAt: string | null;
  doneAt: string | null;
  assignee: { id: number } | null;
};

export type TimelineEntry<T extends TimelineTask> = { task: T; group: TimelineGroup };

export const GROUP_LABELS: Record<TimelineGroup, string> = {
  faite: 'Terminées',
  en_cours: 'En cours',
  a_planifier: 'Temps à indiquer',
  a_venir: 'À venir',
};

const time = (value: string | null) => (value ? new Date(value).getTime() : Number.POSITIVE_INFINITY);
/** Tri sur une suite de clés ; une date absente passe après les autres. */
const byThen = <T extends TimelineTask>(...keys: ((task: T) => number)[]) => (a: T, b: T) => {
  for (const key of keys) {
    const x = key(a);
    const y = key(b);
    if (x === y) continue;
    if (x === Number.POSITIVE_INFINITY) return 1;
    if (y === Number.POSITIVE_INFINITY) return -1;
    return x - y;
  }
  return a.id - b.id;
};

/** Classe une tâche par rapport à `now` (une tâche dont le créneau a commencé reste « en cours » tant qu'elle n'est pas validée). */
export function groupOf(task: TimelineTask, now: Date): TimelineGroup {
  if (task.status === 'terminee') return 'faite';
  if (!task.scheduledStart) return 'a_planifier';
  return new Date(task.scheduledStart).getTime() <= now.getTime() ? 'en_cours' : 'a_venir';
}

/**
 * L'historique dans l'ordre du temps et la tâche à afficher en grand : celle commencée (la plus ancienne d'abord), sinon
 * une tâche de `me` dont le temps reste à indiquer, sinon la prochaine à venir, sinon la dernière terminée.
 */
export function buildTimeline<T extends TimelineTask>(tasks: T[], now: Date, me?: number): { entries: TimelineEntry<T>[]; current: number | null } {
  const done = tasks.filter((task) => groupOf(task, now) === 'faite')
    .sort(byThen((task) => time(task.doneAt ?? task.scheduledEnd ?? task.deadlineAt)));
  const ongoing = tasks.filter((task) => groupOf(task, now) === 'en_cours').sort(byThen((task) => time(task.scheduledStart)));
  const toPlan = tasks.filter((task) => groupOf(task, now) === 'a_planifier').sort(byThen((task) => time(task.deadlineAt)));
  const upcoming = tasks.filter((task) => groupOf(task, now) === 'a_venir').sort(byThen((task) => time(task.scheduledStart)));
  const entries: TimelineEntry<T>[] = [
    ...done.map((task) => ({ task, group: 'faite' as const })),
    ...ongoing.map((task) => ({ task, group: 'en_cours' as const })),
    ...toPlan.map((task) => ({ task, group: 'a_planifier' as const })),
    ...upcoming.map((task) => ({ task, group: 'a_venir' as const })),
  ];
  const mine = (task: T) => me === undefined || task.assignee?.id === me;
  const current = ongoing.find(mine) ?? ongoing[0]
    ?? toPlan.find((task) => me !== undefined && task.assignee?.id === me)
    ?? upcoming.find(mine) ?? upcoming[0] ?? toPlan[0] ?? done.at(-1) ?? null;
  return { entries, current: current?.id ?? null };
}

/** Temps restant avant la fin d'un créneau commencé (« reste 1 h 20 »), ou null. */
export function remainingMinutes(task: Pick<TimelineTask, 'scheduledStart' | 'scheduledEnd' | 'status'>, now: Date): number | null {
  if (task.status === 'terminee' || !task.scheduledStart || !task.scheduledEnd) return null;
  const start = new Date(task.scheduledStart).getTime();
  const end = new Date(task.scheduledEnd).getTime();
  if (now.getTime() < start || now.getTime() >= end) return null;
  return Math.ceil((end - now.getTime()) / 60_000);
}
