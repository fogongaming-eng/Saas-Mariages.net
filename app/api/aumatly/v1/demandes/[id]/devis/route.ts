import { creerDevis, devisSchema } from '@/lib/portail/fiche';
import { preparer, repondre } from '@/lib/portail/route';

export const dynamic = 'force-dynamic';

/** Devis à partir du catalogue : `{ "lignes": [{ "priceItemId": 4, "quantity": 120, "variant": null, "options": [] }], "remisePourcent": 5, "validiteJours": 30 }`. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const pret = await preparer(request, params, devisSchema);
  if ('reponse' in pret) return pret.reponse;
  return repondre(await creerDevis(pret.contexte, pret.id, pret.entree), 201);
}
