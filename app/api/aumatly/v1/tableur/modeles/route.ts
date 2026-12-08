import { contexteEquipe, erreur, nonConnecte, origineAutorisee } from '@/lib/portail/acces';
import { creerModele, modeleSchema } from '@/lib/portail/tableur';
import { repondre } from '@/lib/portail/route';

export const dynamic = 'force-dynamic';

/** Nouveau modèle de tableau : `{ "nom", "colonnes": "Nom, Date, Montant" }`. */
export async function POST(request: Request) {
  if (!origineAutorisee(request)) return erreur('Origine refusée.', 403);
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  const analyse = modeleSchema.safeParse(await request.json().catch(() => null));
  if (!analyse.success) return erreur(analyse.error.issues[0]?.message ?? 'Modèle invalide.', 400);
  return repondre(await creerModele(contexte, analyse.data), 201);
}
