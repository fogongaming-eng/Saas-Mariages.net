import { z } from 'zod';
import { contexteEquipe, erreur, nonConnecte, origineAutorisee } from '@/lib/portail/acces';
import { etatConnexion } from '@/lib/assistant-ia/etat';
import { telechargerModele } from '@/lib/assistant-ia/local';

// Téléchargement du modèle local conseillé par Ollama, progression relayée ligne à ligne (JSON).
export const dynamic = 'force-dynamic';

const schema = z.object({ modele: z.string().trim().max(200) });

export async function POST(request: Request) {
  if (!origineAutorisee(request)) return erreur('Origine refusée.', 403);
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  const etat = etatConnexion(contexte);
  if (!etat.peutRegler) return erreur(etat.raison ?? 'Réglage impossible.', 403);
  const entree = schema.safeParse(await request.json().catch(() => null));
  if (!entree.success) return erreur('Modèle manquant.', 400);
  const resultat = await telechargerModele(entree.data.modele, { signal: request.signal });
  if (!resultat.ok) return erreur(resultat.erreur, resultat.statut);
  return new Response(resultat.flux, { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' } });
}
