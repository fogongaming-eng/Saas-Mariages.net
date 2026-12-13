import { contexteEquipe, erreur, json, nonConnecte, origineAutorisee } from '@/lib/portail/acces';
import { etatConnexion } from '@/lib/assistant-ia/etat';
import { relier } from '@/lib/assistant-ia/fournisseurs';

// Connexion de l'assistant à un modèle : état (sans la clé), et « relier » pour le responsable de l'installation.
export const dynamic = 'force-dynamic';

export async function GET() {
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  return json(etatConnexion(contexte));
}

export async function POST(request: Request) {
  if (!origineAutorisee(request)) return erreur('Origine refusée.', 403);
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  const etat = etatConnexion(contexte);
  if (!etat.peutRegler) return erreur(etat.raison ?? 'Réglage impossible.', 403);
  const resultat = await relier(await request.json().catch(() => ({})));
  if (!resultat.ok) return erreur(resultat.erreur, resultat.statut);
  return json({ ...etatConnexion(contexte), modeles: resultat.modeles });
}
