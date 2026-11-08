import type { LeadStatus } from '@/lib/db/schema';
import { formatWeddingDate } from '@/lib/leads/render';

export type TodoLead = {
  id: number;
  coupleName: string;
  status: LeadStatus;
  createdAt: Date;
  nextFollowUpAt: Date | null;
  followUpCount: number;
};
export type TodoConflict = { date: string; couples: string[] };
export type TodoTask = { id: number; title: string; time: string | null };
export type TodoItem = { key: string; title: string; meta: string; href: string };

const LIMIT = 8;

/** « il y a 5 min », « il y a 2 h », « il y a 3 j ». */
function since(date: Date, now: Date): string {
  const minutes = Math.max(1, Math.round((now.getTime() - date.getTime()) / 60_000));
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  return `il y a ${Math.round(hours / 24)} j`;
}

/**
 * « À faire » de l'accueil : seulement des actions réelles, dans l'ordre où elles pressent — les réponses à préparer
 * (la demande la plus ancienne d'abord), les relances arrivées à échéance, les dates demandées deux fois, les tâches du
 * jour. Au plus huit lignes ; `total` compte tout, pour « Tout voir ».
 */
export function buildTodo(
  input: { leads: TodoLead[]; draftedLeadIds: Set<number>; conflicts: TodoConflict[]; tasksToday: TodoTask[]; now: Date },
  limit = LIMIT,
): { items: TodoItem[]; total: number } {
  const { leads, draftedLeadIds, conflicts, tasksToday, now } = input;
  const all: TodoItem[] = [];

  const waiting = leads.filter((lead) => lead.status === 'nouveau').sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  for (const lead of waiting) {
    all.push({
      key: `reponse-${lead.id}`,
      title: draftedLeadIds.has(lead.id) ? `Relire la réponse prête pour ${lead.coupleName}` : `Répondre à ${lead.coupleName}`,
      meta: `Reçue ${since(lead.createdAt, now)}`,
      href: `/dashboard/demandes/${lead.id}`,
    });
  }

  const due = leads
    .filter((lead) => (lead.status === 'repondu' || lead.status === 'devis') && lead.nextFollowUpAt && lead.nextFollowUpAt.getTime() <= now.getTime())
    .sort((a, b) => a.nextFollowUpAt!.getTime() - b.nextFollowUpAt!.getTime());
  for (const lead of due) {
    all.push({ key: `relance-${lead.id}`, title: `Relancer ${lead.coupleName}`, meta: `Relance n°${lead.followUpCount + 1}`, href: `/dashboard/demandes/${lead.id}` });
  }

  for (const conflict of conflicts) {
    all.push({ key: `date-${conflict.date}`, title: `Même date : ${formatWeddingDate(conflict.date)}`, meta: conflict.couples.join(', '), href: '/dashboard/agenda' });
  }

  for (const task of tasksToday) {
    all.push({ key: `tache-${task.id}`, title: task.title, meta: task.time ? `Aujourd’hui à ${task.time}` : 'Aujourd’hui', href: `/dashboard/taches?tache=${task.id}` });
  }

  return { items: all.slice(0, limit), total: all.length };
}
