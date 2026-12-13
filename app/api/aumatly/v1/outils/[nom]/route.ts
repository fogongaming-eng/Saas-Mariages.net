import { contexteEquipe, erreur, nonConnecte, origineAutorisee } from '@/lib/portail/acces';
import { executerOutil } from '@/lib/portail/outils-ia';
import { repondre } from '@/lib/portail/route';

export const dynamic = 'force-dynamic';

type Parametres = { params: Promise<{ nom: string }> };

/**
 * Exécute un outil métier de l'assistant pour la personne connectée. Open WebUI l'appelle depuis son serveur en
 * transmettant les témoins de la session d'Aumatly : l'outil voit exactement ce que la personne voit dans son espace.
 */
export async function POST(request: Request, { params }: Parametres) {
  if (!origineAutorisee(request)) return erreur('Origine refusée.', 403);
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  const corps = await request.json().catch(() => null);
  return repondre(await executerOutil(contexte, (await params).nom, corps));
}
