import { ajouterReponseClient, reponseClientSchema } from '@/lib/portail/fiche';
import { preparer, repondre } from '@/lib/portail/route';

export const dynamic = 'force-dynamic';

/** Réponse du client reçue ailleurs (téléphone, autre messagerie) : `{ "corps": "…" }`. La relance s'arrête. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const pret = await preparer(request, params, reponseClientSchema);
  if ('reponse' in pret) return pret.reponse;
  return repondre(await ajouterReponseClient(pret.contexte, pret.id, pret.entree.corps), 201);
}
