// Libellés des tâches partagées (pur : pages serveur et composants client).

type TaskLike = { status: 'a_faire' | 'en_cours' | 'terminee'; late: boolean; durationMinutes: number | null };

/** Statut lisible d'une tâche partagée. */
export function taskState(task: TaskLike): { label: string; variant: 'success' | 'warning' | 'muted' | 'secondary' } {
  if (task.status === 'terminee') return { label: 'Terminée', variant: 'success' };
  if (task.late) return { label: 'En retard', variant: 'warning' };
  if (!task.durationMinutes) return { label: 'Temps à indiquer', variant: 'secondary' };
  return { label: 'Planifiée', variant: 'muted' };
}

/** Métiers proposés pour les membres de l'équipe (texte libre accepté). */
export const JOB_SUGGESTIONS = ['Cuisinier', 'Pâtissier', 'Coordination', 'Service', 'Commercial', 'Fleuriste', 'Photographe'];
