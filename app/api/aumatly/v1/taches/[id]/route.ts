import { detailTache, modificationTacheSchema, modifierTache, supprimerTache } from '@/lib/portail/taches';
import { preparer, repondre } from '@/lib/portail/route';

export const dynamic = 'force-dynamic';

type Parametres = { params: Promise<{ id: string }> };

/** Détail d'une tâche de l'espace : client, devis, retours. */
export async function GET(request: Request, { params }: Parametres) {
  const pret = await preparer(request, params);
  if ('reponse' in pret) return pret.reponse;
  return repondre(await detailTache(pret.contexte, pret.id));
}

/** `{ "action": "terminer" | "rouvrir" | "restaurer" }`, `{ "action": "confier", "personneId" }`, `{ "action": "temps", "duree" }`, `{ "action": "deplacer", "debut" }` ou `{ "action": "modifier", … }`. */
export async function PATCH(request: Request, { params }: Parametres) {
  const pret = await preparer(request, params, modificationTacheSchema);
  if ('reponse' in pret) return pret.reponse;
  return repondre(await modifierTache(pret.contexte, pret.id, pret.entree));
}

/** Suppression (corbeille : `restaurer` la fait revenir). */
export async function DELETE(request: Request, { params }: Parametres) {
  const pret = await preparer(request, params);
  if ('reponse' in pret) return pret.reponse;
  return repondre(await supprimerTache(pret.contexte, pret.id));
}
