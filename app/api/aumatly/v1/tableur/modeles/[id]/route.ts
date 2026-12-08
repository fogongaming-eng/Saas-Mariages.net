import { supprimerModele } from '@/lib/portail/tableur';
import { preparer, repondre } from '@/lib/portail/route';

export const dynamic = 'force-dynamic';

/** Supprimer un modèle de tableau de l'espace. */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const pret = await preparer(request, params);
  if ('reponse' in pret) return pret.reponse;
  return repondre(await supprimerModele(pret.contexte, pret.id));
}
