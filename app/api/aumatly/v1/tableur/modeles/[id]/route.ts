import { modeleSchema, modifierModele, supprimerModele } from '@/lib/portail/tableur';
import { preparer, repondre } from '@/lib/portail/route';

export const dynamic = 'force-dynamic';

type Parametres = { params: Promise<{ id: string }> };

/** Modifier un modèle de tableau de l'espace : `{ "nom", "colonnes": "Nom, Date, Montant" }`. */
export async function PATCH(request: Request, { params }: Parametres) {
  const pret = await preparer(request, params, modeleSchema);
  if ('reponse' in pret) return pret.reponse;
  return repondre(await modifierModele(pret.contexte, pret.id, pret.entree));
}

/** Supprimer un modèle de tableau de l'espace. */
export async function DELETE(request: Request, { params }: Parametres) {
  const pret = await preparer(request, params);
  if ('reponse' in pret) return pret.reponse;
  return repondre(await supprimerModele(pret.contexte, pret.id));
}
