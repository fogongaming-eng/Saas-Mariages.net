import { contexteEquipe, erreur, json, nonConnecte } from '@/lib/portail/acces';
import { chiffresEspace, chiffresEspaceSchema } from '@/lib/portail/chiffres-espaces';

export const dynamic = 'force-dynamic';

/**
 * Chiffres d'un espace métier sur 30 jours, comparés aux 30 jours d'avant : `?espace=demandes|devis|clients|taches`,
 * et pour les tâches `&portee=moi|equipe` (les miennes par défaut, comme la page). Données de l'espace seulement.
 */
export async function GET(request: Request) {
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  const parametres = new URL(request.url).searchParams;
  const entree = chiffresEspaceSchema.safeParse({ espace: parametres.get('espace'), portee: parametres.get('portee') ?? undefined });
  if (!entree.success) return erreur('Espace inconnu.', 400);
  return json(await chiffresEspace(contexte, entree.data));
}
