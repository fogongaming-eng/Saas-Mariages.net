import { after } from 'next/server';
import { envoiSchema, envoyerReponse } from '@/lib/portail/fiche';
import { preparer, repondre } from '@/lib/portail/route';

export const dynamic = 'force-dynamic';

/** Réponse relue et validée : `{ "objet", "corps", "via": "mariages" | "email" | "messagerie" }`. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const pret = await preparer(request, params, envoiSchema);
  if ('reponse' in pret) return pret.reponse;
  return repondre(await envoyerReponse(pret.contexte, pret.id, pret.entree, (tache) => after(tache)));
}
