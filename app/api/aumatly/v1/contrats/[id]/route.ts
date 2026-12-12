import { acompteSchema, marquerAcompte } from '@/lib/portail/devis';
import { preparer, repondre } from '@/lib/portail/route';

export const dynamic = 'force-dynamic';

/** Acompte reçu ou non pour la demande `id` : `{ "recu": true }` (saisi par le prestataire, jamais déduit). */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const pret = await preparer(request, params, acompteSchema);
  if ('reponse' in pret) return pret.reponse;
  return repondre(await marquerAcompte(pret.contexte, pret.id, pret.entree.recu));
}
