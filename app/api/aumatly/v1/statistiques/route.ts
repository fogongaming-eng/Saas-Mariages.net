import { contexteEquipe, erreur, estProprietaire, json, nonConnecte } from '@/lib/portail/acces';
import { periodeStatsSchema, statistiques } from '@/lib/portail/statistiques';

export const dynamic = 'force-dynamic';

/** Statistiques commerciales de l'espace : `?periode=7d|30d|90d` (30 jours par défaut). Propriétaire seulement. */
export async function GET(request: Request) {
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  if (!estProprietaire(contexte)) return erreur('Réservé au propriétaire de l’espace.', 403);
  const periode = periodeStatsSchema.parse(new URL(request.url).searchParams.get('periode') ?? undefined);
  return json(await statistiques(contexte.team.id, periode));
}
