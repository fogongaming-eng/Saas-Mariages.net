import { ajouterAgenda } from '@/lib/portail/clients';
import { preparer, repondre } from '@/lib/portail/route';

export const dynamic = 'force-dynamic';

/** Ajoute (ou met à jour) le mariage dans Google Agenda : aucun invité, aucun e-mail envoyé. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const pret = await preparer(request, params);
  if ('reponse' in pret) return pret.reponse;
  return repondre(await ajouterAgenda(pret.contexte, pret.id));
}
