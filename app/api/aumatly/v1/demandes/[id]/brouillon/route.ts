import { z } from 'zod';
import { brouillonSchema, enregistrerBrouillon, genererBrouillon, supprimerBrouillon } from '@/lib/portail/fiche';
import { preparer, repondre } from '@/lib/portail/route';

export const dynamic = 'force-dynamic';

type Parametres = { params: Promise<{ id: string }> };

/** Brouillon rédigé par l'agent : `{ "consigne": "proposer une dégustation" }` (facultative). */
export async function POST(request: Request, { params }: Parametres) {
  const pret = await preparer(request, params, z.object({ consigne: z.string().max(500).optional() }).nullish().transform((v) => v ?? {}));
  if ('reponse' in pret) return pret.reponse;
  return repondre(await genererBrouillon(pret.contexte, pret.id, pret.entree.consigne));
}

/** Texte relu ou écrit à la main : `{ "objet": "…", "corps": "…" }`. */
export async function PUT(request: Request, { params }: Parametres) {
  const pret = await preparer(request, params, brouillonSchema);
  if ('reponse' in pret) return pret.reponse;
  return repondre(await enregistrerBrouillon(pret.contexte, pret.id, pret.entree));
}

export async function DELETE(request: Request, { params }: Parametres) {
  const pret = await preparer(request, params);
  if ('reponse' in pret) return pret.reponse;
  return repondre(await supprimerBrouillon(pret.contexte, pret.id));
}
