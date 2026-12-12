import { contexteEquipe, erreur, json, nonConnecte, origineAutorisee } from '@/lib/portail/acces';
import { listerContrats, signatureSchema, signerDevis } from '@/lib/portail/devis';
import { repondre } from '@/lib/portail/route';

export const dynamic = 'force-dynamic';

/** Devis préparés et contrats signés, montant signé et acomptes reçus. */
export async function GET() {
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  return json(await listerContrats(contexte));
}

/** Le client a signé ce devis : `{ demandeId, devisId }`. */
export async function POST(request: Request) {
  if (!origineAutorisee(request)) return erreur('Origine refusée.', 403);
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  const analyse = signatureSchema.safeParse(await request.json().catch(() => null));
  if (!analyse.success) return erreur('Choisissez le client et son devis.', 400);
  return repondre(await signerDevis(contexte, analyse.data));
}
