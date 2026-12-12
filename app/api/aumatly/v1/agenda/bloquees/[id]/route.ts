import { debloquerDate } from '@/lib/portail/agenda';
import { preparer, repondre } from '@/lib/portail/route';

export const dynamic = 'force-dynamic';

/** Libérer une date bloquée de l'espace. */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const pret = await preparer(request, params);
  if ('reponse' in pret) return pret.reponse;
  return repondre(await debloquerDate(pret.contexte, pret.id));
}
