import { enregistrerPrestation, prestationSchema, retirerPrestation } from '@/lib/portail/devis';
import { preparer, repondre } from '@/lib/portail/route';

export const dynamic = 'force-dynamic';

type Parametres = { params: Promise<{ id: string }> };

/** Modifier une prestation (toute la fiche, propriétaire). */
export async function PATCH(request: Request, { params }: Parametres) {
  const pret = await preparer(request, params, prestationSchema);
  if ('reponse' in pret) return pret.reponse;
  return repondre(await enregistrerPrestation(pret.contexte, pret.entree, pret.id));
}

/** Retirer une prestation de la bibliothèque (les devis déjà faits la gardent). */
export async function DELETE(request: Request, { params }: Parametres) {
  const pret = await preparer(request, params);
  if ('reponse' in pret) return pret.reponse;
  return repondre(await retirerPrestation(pret.contexte, pret.id));
}
