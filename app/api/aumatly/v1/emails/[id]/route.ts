import { lireEmail, requalificationSchema, requalifierEmail } from '@/lib/portail/emails';
import { preparer, repondre } from '@/lib/portail/route';

export const dynamic = 'force-dynamic';

type Parametres = { params: Promise<{ id: string }> };

/** Contenu d'un e-mail de l'espace, relu dans Gmail (Aumatly ne stocke pas les messages). */
export async function GET(request: Request, { params }: Parametres) {
  const pret = await preparer(request, params);
  if ('reponse' in pret) return pret.reponse;
  return repondre(await lireEmail(pret.contexte, pret.id));
}

/** Requalifier : `{ "categorie": "demande" | "couple" | "administratif" | "publicite" | "autre" }`. */
export async function PATCH(request: Request, { params }: Parametres) {
  const pret = await preparer(request, params, requalificationSchema);
  if ('reponse' in pret) return pret.reponse;
  return repondre(await requalifierEmail(pret.contexte, pret.id, pret.entree.categorie));
}
