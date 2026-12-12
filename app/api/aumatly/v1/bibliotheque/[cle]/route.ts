import { contexteEquipe, nonConnecte } from '@/lib/portail/acces';
import { repondre } from '@/lib/portail/route';
import { visualiser } from '@/lib/portail/visualisation';

export const dynamic = 'force-dynamic';

type Parametres = { params: Promise<{ cle: string }> };

/**
 * Vue « œil » d'un élément de la bibliothèque : `devis-<n>` (devis ou contrat), `rapport-<n>`, `drive-<id Google>`.
 * Données de l'espace seulement ; un élément d'un autre prestataire répond « introuvable ».
 */
export async function GET(_: Request, { params }: Parametres) {
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  return repondre(await visualiser(contexte, (await params).cle));
}
