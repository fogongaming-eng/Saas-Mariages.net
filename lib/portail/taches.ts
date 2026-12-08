import 'server-only';

import { z } from 'zod';
import type { ContexteEquipe } from '@/lib/portail/acces';
import type { Resultat } from '@/lib/portail/fiche';
import { newTaskData } from '@/lib/production/new-task-data';
import {
  ProductionError, addTaskFeedback, assignTask, createTask, deleteTask, listTasks, restoreTask, setTaskDone, taskDetail, updateTask,
  type Actor,
} from '@/lib/production/service';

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
  const [toutes, donnees] = await Promise.all([
    listTasks(contexte.team.id, { doneSince: new Date(Date.now() - JOURS_HISTORIQUE * 86_400_000) }),
    newTaskData(contexte.team.id, contexte.user.id),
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
  };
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
): Promise<Resultat> {
  const qui = acteur(contexte);
  try {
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
