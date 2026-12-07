import { contexteEquipe, erreur, estProprietaire, identifiant, json, nonConnecte } from '@/lib/portail/acces';
import { execution } from '@/lib/portail/supervision';

export const dynamic = 'force-dynamic';

type Parametres = { params: Promise<{ id: string }> };

/** Une exécution d'agent et ses étapes. Celle d'un autre espace répond « introuvable », comme une fiche inconnue. */
export async function GET(_: Request, { params }: Parametres) {
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  if (!estProprietaire(contexte)) return erreur('Réservé au propriétaire de l’espace.', 403);
  const id = identifiant((await params).id);
  if (!id) return erreur('Identifiant invalide.', 400);
  const detail = await execution(contexte.team.id, id);
  return detail ? json(detail) : erreur('Exécution introuvable.', 404);
}
