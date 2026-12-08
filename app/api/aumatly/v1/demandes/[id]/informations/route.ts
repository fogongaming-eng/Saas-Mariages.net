import { informationsSchema, modifierDemande } from '@/lib/portail/fiche';
import { preparer, repondre } from '@/lib/portail/route';

export const dynamic = 'force-dynamic';

/** Fiche corrigée à la main : nom du couple, contact, date, invités, lieu, budget, notes. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const pret = await preparer(request, params, informationsSchema);
  if ('reponse' in pret) return pret.reponse;
  return repondre(await modifierDemande(pret.contexte, pret.id, pret.entree));
}
