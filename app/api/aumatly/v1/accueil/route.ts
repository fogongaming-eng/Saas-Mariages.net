import { contexteEquipe, json, nonConnecte } from '@/lib/portail/acces';
import { donneesAccueil } from '@/lib/portail/accueil';

export const dynamic = 'force-dynamic';

/** Accueil du portail : à faire, chiffres clés, pipeline (ou mise en route d'un espace neuf, ou tâches d'un profil). */
export async function GET() {
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  return json(await donneesAccueil(contexte));
}
