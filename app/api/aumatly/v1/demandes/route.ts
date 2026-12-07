import { contexteEquipe, json, nonConnecte } from '@/lib/portail/acces';
import { filtreDemandesSchema, listerDemandes } from '@/lib/portail/demandes';

export const dynamic = 'force-dynamic';

/** Demandes de l'équipe : `?statut=nouveau&q=martin&page=2`. Paramètre invalide = sans filtre, comme la page. */
export async function GET(request: Request) {
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  const params = new URL(request.url).searchParams;
  const filtre = filtreDemandesSchema.parse({ statut: params.get('statut'), q: params.get('q'), page: params.get('page') ?? undefined });
  return json(await listerDemandes(contexte.team.id, filtre));
}
