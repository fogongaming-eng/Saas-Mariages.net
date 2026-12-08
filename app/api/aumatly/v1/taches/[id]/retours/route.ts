import { ajouterRetour, retourSchema } from '@/lib/portail/taches';
import { preparer, repondre } from '@/lib/portail/route';

export const dynamic = 'force-dynamic';

/** Retour sur une tâche (question, erreur) : `{ "texte": "…" }`, notifié à l'autre partie. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const pret = await preparer(request, params, retourSchema);
  if ('reponse' in pret) return pret.reponse;
  return repondre(await ajouterRetour(pret.contexte, pret.id, pret.entree.texte), 201);
}
