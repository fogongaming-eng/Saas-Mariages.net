import { dupliquerPrestation } from '@/lib/portail/devis';
import { preparer, repondre } from '@/lib/portail/route';

export const dynamic = 'force-dynamic';

/** Dupliquer une prestation : une copie « … (copie) » à ajuster. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const pret = await preparer(request, params);
  if ('reponse' in pret) return pret.reponse;
  return repondre(await dupliquerPrestation(pret.contexte, pret.id), 201);
}
