import 'server-only';

import { z } from 'zod';
import type { ContexteEquipe } from '@/lib/portail/acces';
import type { Resultat } from '@/lib/portail/fiche';
import { randomUUID } from 'node:crypto';
import { newTaskData } from '@/lib/production/new-task-data';
import { declineTaskProposal, taskProposals } from '@/lib/production/proposals';
import { proposeProduction } from '@/lib/production/recipes';
import {
  ProductionError, addTaskFeedback, assignTask, createTask, createTasks, deleteTask, listTasks, rescheduleTask, restoreTask, setTaskDone,
  setTaskDuration, taskDetail, updateTask, type Actor,
} from '@/lib/production/service';
import { formatDuration, formatSlot, parisInstant, parseDuration } from '@/lib/production/time';

// Tâches dans la nouvelle interface (refonte du 8 déc. 2026, remplace /dashboard/taches) : les mêmes services
// (lib/production/service.ts), avec leurs règles (qui peut modifier, confier, supprimer ; placement sur le planning ;
// notifications). Chaque lecture et chaque modification restent dans l'espace connecté.

const JOURS_HISTORIQUE = 30;

export const acteur = (contexte: Pick<ContexteEquipe, 'team' | 'user' | 'role'>): Actor => ({
  teamId: contexte.team.id, userId: contexte.user.id, isOwner: contexte.role === 'owner',
});

export const filtreTachesSchema = z.object({ portee: z.enum(['moi', 'equipe']).catch('moi') });

/** Les miennes (que je réalise ou que j'ai envoyées) ou toute l'équipe ; terminées depuis 30 jours comprises. */
export async function listerTaches(contexte: Pick<ContexteEquipe, 'team' | 'user' | 'role'>, portee: 'moi' | 'equipe') {
  const [toutes, donnees, propositions] = await Promise.all([
    listTasks(contexte.team.id, { doneSince: new Date(Date.now() - JOURS_HISTORIQUE * 86_400_000) }),
    newTaskData(contexte.team.id, contexte.user.id),
    // « Voulez-vous préparer les tâches de ce devis signé ? » : réservé à la coordination (propriétaire).
    contexte.role === 'owner' ? taskProposals(contexte.team.id) : Promise.resolve([]),
  ]);
  const taches = portee === 'equipe'
    ? toutes
    : toutes.filter((tache) => tache.assignee?.id === contexte.user.id || tache.createdBy?.id === contexte.user.id);
  return {
    portee,
    moi: contexte.user.id,
    proprietaire: contexte.role === 'owner',
    taches,
    membres: donnees.members,
    clients: donnees.clients.map((client) => ({ id: client.id, nom: client.name, date: client.eventDate })),
    // Devis de chaque client : la liste des recettes en est tirée (« Préparer la production »).
    devis: donnees.quotes.map((devis) => ({ id: devis.id, demandeId: devis.leadId, statut: devis.status, creeLe: devis.createdAt })),
    propositions: propositions.map((proposition) => ({
      devisId: proposition.quoteId, demandeId: proposition.leadId, client: proposition.client, date: proposition.eventDate, totalCentimes: proposition.totalCents,
    })),
  };
}

/** « 2026-11-14T09:30 » saisi dans la page = heure de Paris. */
function heureDeParis(valeur: string): Date | null {
  const morceaux = valeur.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/);
  if (!morceaux) return null;
  return parisInstant(morceaux[1]!, Number(morceaux[2]) * 60 + Number(morceaux[3]));
}

/** Le détail d'une tâche : client, devis, retours. */
export async function detailTache(contexte: Pick<ContexteEquipe, 'team'>, tacheId: number): Promise<Resultat<{ detail: Awaited<ReturnType<typeof taskDetail>> }>> {
  try {
    return { ok: true, detail: await taskDetail(contexte.team.id, tacheId) };
  } catch (cause) {
    return erreurDe(cause);
  }
}

function erreurDe(cause: unknown): { ok: false; erreur: string; statut: number } {
  if (cause instanceof ProductionError) {
    const introuvable = /introuvable|n’existe|pas dans votre espace/i.test(cause.message);
    return { ok: false, erreur: cause.message, statut: introuvable ? 404 : 403 };
  }
  throw cause;
}

export const nouvelleTacheSchema = z.object({
  titre: z.string().trim().min(1, 'Donnez un titre à la tâche.').max(200),
  description: z.string().trim().max(4000).optional().default(''),
  personneId: z.number().int().positive().nullable().optional(),
  demandeId: z.number().int().positive().nullable().optional(),
  echeance: z.string().trim().max(40).nullable().optional(),
  dureeMinutes: z.number().int().min(5, 'Indiquez un temps entre 5 minutes et 7 jours.').max(7 * 24 * 60).nullable().optional(),
});

const echeanceDe = (valeur: string | null | undefined) => (valeur ? new Date(valeur.length === 10 ? `${valeur}T12:00:00` : valeur) : null);

export async function creerTache(contexte: Pick<ContexteEquipe, 'team' | 'user' | 'role'>, entree: z.infer<typeof nouvelleTacheSchema>): Promise<Resultat<{ id: number }>> {
  try {
    const { task } = await createTask(acteur(contexte), {
      title: entree.titre, description: entree.description, assigneeId: entree.personneId ?? null, leadId: entree.demandeId ?? null,
      deadlineAt: echeanceDe(entree.echeance), durationMinutes: entree.dureeMinutes ?? null,
    });
    return { ok: true, id: task.id };
  } catch (cause) {
    const erreur = erreurDe(cause);
    return { ...erreur, statut: erreur.statut === 403 ? 400 : erreur.statut };
  }
}

export const modificationTacheSchema = z.union([
  z.object({ action: z.literal('terminer') }),
  z.object({ action: z.literal('rouvrir') }),
  z.object({ action: z.literal('restaurer') }),
  z.object({ action: z.literal('confier'), personneId: z.number().int().positive().nullable() }),
  // « Mon temps » : la personne qui réalise indique le temps nécessaire, la tâche se place sur son planning.
  z.object({ action: z.literal('temps'), duree: z.string().trim().min(1, 'Indiquez un temps.').max(40) }),
  // Déplacer la tâche sur le planning (jour et heure de Paris).
  z.object({ action: z.literal('deplacer'), debut: z.string().trim().max(20) }),
  z.object({
    action: z.literal('modifier'),
    titre: z.string().trim().min(1, 'Donnez un titre à la tâche.').max(200).optional(),
    description: z.string().trim().max(4000).optional(),
    echeance: z.string().trim().max(40).nullable().optional(),
    dureeMinutes: z.number().int().min(5).max(7 * 24 * 60).nullable().optional(),
  }),
]);

export async function modifierTache(
  contexte: Pick<ContexteEquipe, 'team' | 'user' | 'role'>, tacheId: number, entree: z.infer<typeof modificationTacheSchema>,
): Promise<Resultat<{ message?: string; avertissement?: string }>> {
  const qui = acteur(contexte);
  try {
    if (entree.action === 'temps') {
      const minutes = parseDuration(entree.duree);
      if (!minutes) return { ok: false, erreur: 'Temps illisible : écrivez par exemple « 2 h 30 », « 90 » ou « 45 min ».', statut: 400 };
      const { placement } = await setTaskDuration(qui, tacheId, minutes);
      return placement.late
        ? { ok: true, avertissement: `Pas assez de temps avant l’échéance : au plus tôt ${formatSlot(placement.start, placement.end)}. La coordination est prévenue.` }
        : { ok: true, message: `${formatDuration(minutes)}, prévue ${formatSlot(placement.start, placement.end)}.` };
    }
    if (entree.action === 'deplacer') {
      const debut = heureDeParis(entree.debut);
      if (!debut) return { ok: false, erreur: 'Choisissez un jour et une heure.', statut: 400 };
      const placement = await rescheduleTask(qui, tacheId, debut);
      const notes = [placement.late ? 'elle finira après l’échéance' : '', placement.conflicts.length ? 'une autre tâche est prévue au même moment' : ''].filter(Boolean);
      return notes.length
        ? { ok: true, avertissement: `Déplacée ${formatSlot(placement.start, placement.end)} : ${notes.join(', ')}.` }
        : { ok: true, message: `Déplacée ${formatSlot(placement.start, placement.end)}.` };
    }
    if (entree.action === 'terminer' || entree.action === 'rouvrir') await setTaskDone(qui, tacheId, entree.action === 'terminer');
    else if (entree.action === 'restaurer') await restoreTask(qui, tacheId);
    else if (entree.action === 'confier') await assignTask(qui, tacheId, entree.personneId);
    else {
      await updateTask(qui, tacheId, {
        ...(entree.titre !== undefined ? { title: entree.titre } : {}),
        ...(entree.description !== undefined ? { description: entree.description } : {}),
        ...(entree.echeance !== undefined ? { deadlineAt: echeanceDe(entree.echeance) } : {}),
        ...(entree.dureeMinutes !== undefined ? { durationMinutes: entree.dureeMinutes } : {}),
      });
    }
    return { ok: true };
  } catch (cause) {
    return erreurDe(cause);
  }
}

export async function supprimerTache(contexte: Pick<ContexteEquipe, 'team' | 'user' | 'role'>, tacheId: number): Promise<Resultat> {
  try {
    await deleteTask(acteur(contexte), tacheId);
    return { ok: true };
  } catch (cause) {
    return erreurDe(cause);
  }
}

export const retourSchema = z.object({ texte: z.string().trim().min(1, 'Écrivez votre retour.').max(2000) });

export async function ajouterRetour(contexte: Pick<ContexteEquipe, 'team' | 'user' | 'role'>, tacheId: number, texte: string): Promise<Resultat> {
  try {
    await addTaskFeedback(acteur(contexte), tacheId, texte);
    return { ok: true };
  } catch (cause) {
    return erreurDe(cause);
  }
}

export const propositionProductionSchema = z.object({ devisId: z.number().int().positive() });

/**
 * « Préparer la production » : l'IA établit la liste des recettes à partir du devis (sous runAgent : trace, plafonds,
 * arrêt d'urgence) ; sans IA, une tâche par ligne du devis, en le disant. Rien n'est créé avant l'envoi.
 */
export async function proposerProduction(contexte: Pick<ContexteEquipe, 'team'>, devisId: number): Promise<Resultat<{
  demande: { id: number; nom: string; date: string | null }; devisId: number; source: 'ia' | 'devis';
  taches: { titre: string; precisions: string }[]; verifications: string[];
}>> {
  const proposition = await proposeProduction(contexte.team.id, devisId, `production-${devisId}-${randomUUID()}`);
  if (!proposition.ok) return { ok: false, erreur: proposition.error, statut: 400 };
  return {
    ok: true,
    demande: { id: proposition.lead.id, nom: proposition.lead.coupleName, date: proposition.lead.weddingDate },
    devisId: proposition.quoteId,
    source: proposition.source,
    taches: proposition.tasks.map((tache) => ({ titre: tache.title, precisions: tache.detail ?? '' })),
    verifications: proposition.checks,
  };
}

export const envoiProductionSchema = z.object({
  demandeId: z.number().int().positive(),
  devisId: z.number().int().positive(),
  echeance: z.string().trim().max(20).nullable().optional(),
  taches: z.array(z.object({
    titre: z.string().trim().min(1).max(200),
    description: z.string().trim().max(4000).optional().default(''),
    personneId: z.number().int().positive().nullable().optional(),
  })).min(1, 'Ajoutez au moins une tâche.').max(60),
});

/** La coordination envoie la liste relue : chaque personne reçoit ses tâches (indication sur ses appareils). */
export async function envoyerProduction(contexte: Pick<ContexteEquipe, 'team' | 'user' | 'role'>, entree: z.infer<typeof envoiProductionSchema>): Promise<Resultat<{ nombre: number; message: string }>> {
  const echeance = entree.echeance ? heureDeParis(entree.echeance) : null;
  if (entree.echeance && !echeance) return { ok: false, erreur: 'Échéance illisible : choisissez un jour et une heure.', statut: 400 };
  try {
    const creees = await createTasks(acteur(contexte), {
      leadId: entree.demandeId, quoteId: entree.devisId, deadlineAt: echeance,
      tasks: entree.taches.map((tache) => ({ title: tache.titre, description: tache.description, assigneeId: tache.personneId ?? null })),
    });
    const n = creees.length;
    return { ok: true, nombre: n, message: `${n} tâche${n > 1 ? 's' : ''} envoyée${n > 1 ? 's' : ''}.` };
  } catch (cause) {
    return erreurDe(cause);
  }
}

/** « Non merci » à la proposition d'un devis signé : elle ne revient pas (les tâches restent possibles à la main). */
export async function refuserPropositionTaches(contexte: Pick<ContexteEquipe, 'team' | 'role'>, devisId: number): Promise<Resultat<{ message: string }>> {
  if (contexte.role !== 'owner') return { ok: false, erreur: 'Seule la coordination de l’espace peut refuser cette proposition.', statut: 403 };
  if (!(await declineTaskProposal(contexte.team.id, devisId))) return { ok: false, erreur: 'Ce devis n’existe pas dans votre espace.', statut: 404 };
  return { ok: true, message: 'C’est noté : vous pourrez toujours créer ces tâches à la main.' };
}
