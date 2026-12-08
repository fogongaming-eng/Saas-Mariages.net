import { z } from 'zod';
import { appliquerModele } from '@/lib/portail/fiche';
import { preparer, repondre } from '@/lib/portail/route';

export const dynamic = 'force-dynamic';

/** Modèle de réponse de l'espace appliqué en brouillon : `{ "modeleId": 3 }`. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const pret = await preparer(request, params, z.object({ modeleId: z.number().int().positive() }));
  if ('reponse' in pret) return pret.reponse;
  return repondre(await appliquerModele(pret.contexte, pret.id, pret.entree.modeleId));
}
