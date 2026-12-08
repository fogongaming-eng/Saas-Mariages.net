import { contexteEquipe, erreur, nonConnecte, origineAutorisee } from '@/lib/portail/acces';
import { propositionSchema, repondreProposition } from '@/lib/portail/tableur';
import { repondre } from '@/lib/portail/route';

export const dynamic = 'force-dynamic';

/** Répondre à une proposition de tableau tenu à jour : `{ "source": "clients", "accepter": true }`. */
export async function POST(request: Request) {
  if (!origineAutorisee(request)) return erreur('Origine refusée.', 403);
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  const analyse = propositionSchema.safeParse(await request.json().catch(() => null));
  if (!analyse.success) return erreur('Proposition inconnue.', 400);
  return repondre(await repondreProposition(contexte, analyse.data));
}
