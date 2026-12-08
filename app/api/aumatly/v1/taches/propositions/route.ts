import { contexteEquipe, erreur, nonConnecte, origineAutorisee } from '@/lib/portail/acces';
import { propositionProductionSchema, refuserPropositionTaches } from '@/lib/portail/taches';
import { repondre } from '@/lib/portail/route';

export const dynamic = 'force-dynamic';

/** « Non merci » à la proposition de préparer les tâches d'un devis signé : `{ "devisId" }` (coordination seulement). */
export async function POST(request: Request) {
  if (!origineAutorisee(request)) return erreur('Origine refusée.', 403);
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  const analyse = propositionProductionSchema.safeParse(await request.json().catch(() => null));
  if (!analyse.success) return erreur('Devis invalide.', 400);
  return repondre(await refuserPropositionTaches(contexte, analyse.data.devisId));
}
