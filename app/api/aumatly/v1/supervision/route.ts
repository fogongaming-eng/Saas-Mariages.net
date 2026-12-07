import { contexteEquipe, erreur, estProprietaire, json, nonConnecte } from '@/lib/portail/acces';
import { periodeSchema, supervision } from '@/lib/portail/supervision';

export const dynamic = 'force-dynamic';

/**
 * Supervision des agents de l'espace : `?periode=24h|7d|30d|90d` (7 jours par défaut, valeur inconnue = 7 jours).
 * Réservée au propriétaire de l'espace : un profil d'équipe (connexion par QR code) ne voit pas les coûts.
 */
export async function GET(request: Request) {
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  if (!estProprietaire(contexte)) return erreur('Réservé au propriétaire de l’espace.', 403);
  const periode = periodeSchema.parse(new URL(request.url).searchParams.get('periode') ?? undefined);
  return json(await supervision(contexte.team.id, periode));
}
