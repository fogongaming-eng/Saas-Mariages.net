'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { requireTeam } from '@/lib/team';
import {
  ProductionError, addTaskFeedback, assignTask, createTask, createTasks, deleteTask, eventsFor, markEventsRead, rescheduleTask,
  restoreTask, setTaskDone, setTaskDuration, taskDetail, updateTask, type Actor, type TaskDetail, type TeamEvent,
} from '@/lib/production/service';
import { proposeProduction, type ProductionProposal } from '@/lib/production/recipes';
import { formatDuration, formatSlot, parisInstant, parseDuration } from '@/lib/production/time';

export type ProductionState = { error?: string; success?: string; warning?: string };

async function actor(): Promise<Actor> {
  const { team, user, role } = await requireTeam();
  return { teamId: team.id, userId: user.id, isOwner: role === 'owner' };
}

function refresh() {
  revalidatePath('/dashboard/taches');
  revalidatePath('/dashboard/agenda', 'layout');
  revalidatePath('/dashboard');
}

/** Erreurs attendues (droits, saisie) dites telles quelles ; le reste reste au journal. */
async function guarded<T extends ProductionState>(label: string, work: () => Promise<T>): Promise<T | ProductionState> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof ProductionError) return { error: error.message };
    console.error(label, error instanceof Error ? error.message : 'erreur inattendue');
    return { error: 'L’action n’a pas abouti. Réessayez.' };
  }
}

const id = (value: FormDataEntryValue | null) => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
};
/** « 2026-11-14T09:30 » saisi dans la page = heure de Paris. */
function parisLocal(value: string): Date | null {
  const match = value.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/);
  if (!match) return null;
  return parisInstant(match[1]!, Number(match[2]) * 60 + Number(match[3]));
}

/** Une tâche envoyée à un membre (avec ou sans temps). */
export async function createProductionTaskAction(_: ProductionState, formData: FormData): Promise<ProductionState> {
  return guarded('Création de tâche partagée', async () => {
    const duration = String(formData.get('duration') ?? '').trim();
    const minutes = duration ? parseDuration(duration) : null;
    if (duration && !minutes) return { error: 'Temps illisible : écrivez par exemple « 2 h 30 » ou « 45 min ».' };
    const deadlineValue = String(formData.get('deadline') ?? '').trim();
    const deadline = deadlineValue ? parisLocal(deadlineValue) : null;
    if (deadlineValue && !deadline) return { error: 'Échéance illisible.' };
    const { task, placement } = await createTask(await actor(), {
      title: String(formData.get('title') ?? ''),
      description: String(formData.get('description') ?? ''),
      assigneeId: id(formData.get('assigneeId')),
      leadId: id(formData.get('leadId')),
      quoteId: id(formData.get('quoteId')),
      deadlineAt: deadline,
      durationMinutes: minutes,
    });
    refresh();
    return {
      success: `« ${task.title} » envoyée${placement ? `, prévue ${formatSlot(placement.start, placement.end)}` : ''}.`,
      warning: placement?.late ? 'Elle finira après l’échéance.' : undefined,
    };
  });
}

/** La personne qui réalise donne son temps : la tâche se place sur son planning. */
export async function setDurationAction(_: ProductionState, formData: FormData): Promise<ProductionState> {
  return guarded('Temps d’une tâche', async () => {
    const taskId = id(formData.get('taskId'));
    const minutes = parseDuration(String(formData.get('duration') ?? ''));
    if (!taskId) return { error: 'Tâche invalide.' };
    if (!minutes) return { error: 'Temps illisible : écrivez par exemple « 2 h 30 », « 90 » ou « 45 min ».' };
    const { placement } = await setTaskDuration(await actor(), taskId, minutes);
    refresh();
    return placement.late
      ? { warning: `Pas assez de temps avant l’échéance : au plus tôt ${formatSlot(placement.start, placement.end)}. La coordination est prévenue.` }
      : { success: `${formatDuration(minutes)}, prévue ${formatSlot(placement.start, placement.end)}.` };
  });
}

/** Réorganisation du planning par la personne qui réalise. */
export async function rescheduleAction(_: ProductionState, formData: FormData): Promise<ProductionState> {
  return guarded('Déplacement d’une tâche', async () => {
    const taskId = id(formData.get('taskId'));
    const start = parisLocal(String(formData.get('start') ?? ''));
    if (!taskId || !start) return { error: 'Choisissez un jour et une heure.' };
    const placement = await rescheduleTask(await actor(), taskId, start);
    refresh();
    const notes = [placement.late ? 'elle finira après l’échéance' : '', placement.conflicts.length ? 'une autre tâche est prévue au même moment' : ''].filter(Boolean);
    return notes.length
      ? { warning: `Déplacée ${formatSlot(placement.start, placement.end)} : ${notes.join(', ')}.` }
      : { success: `Déplacée ${formatSlot(placement.start, placement.end)}.` };
  });
}

export async function setDoneAction(_: ProductionState, formData: FormData): Promise<ProductionState> {
  return guarded('Tâche terminée', async () => {
    const taskId = id(formData.get('taskId'));
    if (!taskId) return { error: 'Tâche invalide.' };
    const done = formData.get('done') !== 'false';
    await setTaskDone(await actor(), taskId, done);
    refresh();
    return { success: done ? 'Tâche terminée : la coordination est prévenue.' : 'Tâche rouverte.' };
  });
}

export async function addFeedbackAction(_: ProductionState, formData: FormData): Promise<ProductionState> {
  return guarded('Retour sur une tâche', async () => {
    const taskId = id(formData.get('taskId'));
    if (!taskId) return { error: 'Tâche invalide.' };
    await addTaskFeedback(await actor(), taskId, String(formData.get('body') ?? ''));
    refresh();
    return { success: 'Retour envoyé.' };
  });
}

export async function assignTaskAction(_: ProductionState, formData: FormData): Promise<ProductionState> {
  return guarded('Tâche confiée', async () => {
    const taskId = id(formData.get('taskId'));
    if (!taskId) return { error: 'Tâche invalide.' };
    await assignTask(await actor(), taskId, id(formData.get('assigneeId')));
    refresh();
    return { success: 'Tâche confiée.' };
  });
}

/** Modifier une tâche : titre, description, échéance, durée, personne (champs absents du formulaire : inchangés). */
export async function updateTaskAction(_: ProductionState, formData: FormData): Promise<ProductionState> {
  return guarded('Tâche modifiée', async () => {
    const taskId = id(formData.get('taskId'));
    if (!taskId) return { error: 'Tâche invalide.' };
    const field = (name: string) => (formData.has(name) ? String(formData.get(name) ?? '').trim() : undefined);
    const duration = field('duration');
    const minutes = duration ? parseDuration(duration) : duration === '' ? null : undefined;
    if (duration && !minutes) return { error: 'Temps illisible : écrivez par exemple « 2 h 30 » ou « 45 min ».' };
    const deadlineValue = field('deadline');
    const deadline = deadlineValue ? parisLocal(deadlineValue) : deadlineValue === '' ? null : undefined;
    if (deadlineValue && !deadline) return { error: 'Échéance illisible.' };
    const assignee = field('assigneeId');
    await updateTask(await actor(), taskId, {
      title: field('title'),
      description: field('description'),
      deadlineAt: deadline,
      durationMinutes: minutes,
      assigneeId: assignee === undefined ? undefined : id(assignee),
    });
    refresh();
    return { success: 'Modifications enregistrées.' };
  });
}

/** Supprimer une tâche (créateur ou propriétaire) ; « Annuler » la rétablit. */
export async function deleteTaskAction(taskId: number): Promise<ProductionState> {
  return guarded('Tâche supprimée', async () => {
    await deleteTask(await actor(), taskId);
    refresh();
    return { success: 'Tâche supprimée.' };
  });
}

export async function restoreTaskAction(taskId: number): Promise<ProductionState> {
  return guarded('Tâche rétablie', async () => {
    await restoreTask(await actor(), taskId);
    refresh();
    return { success: 'Tâche rétablie.' };
  });
}

/** Fiche d'une tâche (onglets Tâche, Client, Devis) pour la page. */
export async function taskDetailAction(taskId: number): Promise<{ ok: true; detail: TaskDetail } | { ok: false; error: string }> {
  const me = await actor();
  try {
    return { ok: true, detail: await taskDetail(me.teamId, taskId) };
  } catch (error) {
    if (error instanceof ProductionError) return { ok: false, error: error.message };
    throw error;
  }
}

/** Liste des recettes proposée par l'IA à partir du devis (rien n'est créé). */
export async function proposeProductionAction(quoteId: number): Promise<ProductionProposal> {
  const me = await actor();
  if (!Number.isInteger(quoteId) || quoteId < 1) return { ok: false, error: 'Devis invalide.' };
  return proposeProduction(me.teamId, quoteId, `production-${quoteId}-${randomUUID()}`);
}

/** La coordination envoie la liste relue : chaque personne reçoit ses tâches, avec une indication sur ses appareils. */
export async function sendProductionAction(input: {
  leadId: number; quoteId: number; deadline: string | null;
  tasks: { title: string; description: string; assigneeId: number | null }[];
}): Promise<ProductionState> {
  return guarded('Envoi de la production', async () => {
    const deadline = input.deadline ? parisLocal(input.deadline) : null;
    const created = await createTasks(await actor(), { leadId: input.leadId, quoteId: input.quoteId, deadlineAt: deadline, tasks: input.tasks });
    refresh();
    revalidatePath(`/dashboard/demandes/${input.leadId}`);
    return { success: `${created.length} tâche${created.length > 1 ? 's' : ''} envoyée${created.length > 1 ? 's' : ''}.` };
  });
}

/** Indications du membre connecté (cloche), et leur lecture. */
export async function teamEventsAction(): Promise<TeamEvent[]> {
  const me = await actor();
  return eventsFor(me.teamId, me.userId, { limit: 20 });
}

export async function markTeamEventsReadAction(): Promise<void> {
  const me = await actor();
  await markEventsRead(me.teamId, me.userId);
}

/** « Non merci » à « Voulez-vous préparer les tâches de ce devis signé ? » : la proposition ne revient pas. */
export async function declineTaskProposalAction(quoteId: number): Promise<ProductionState> {
  const { team, role } = await requireTeam();
  if (role !== 'owner') return { error: 'Seule la coordination de l’espace peut refuser cette proposition.' };
  if (!Number.isInteger(quoteId) || quoteId <= 0) return { error: 'Devis invalide.' };
  const { declineTaskProposal } = await import('@/lib/production/proposals');
  if (!(await declineTaskProposal(team.id, quoteId))) return { error: 'Ce devis n’existe pas dans votre espace.' };
  refresh();
  return { success: 'C’est noté : vous pourrez toujours créer ces tâches à la main.' };
}
