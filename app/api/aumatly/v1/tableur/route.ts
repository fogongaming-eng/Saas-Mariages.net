import { contexteEquipe, erreur, json, nonConnecte, origineAutorisee } from '@/lib/portail/acces';
import { creationTableauSchema, creerTableau, listerTableaux } from '@/lib/portail/tableur';
import { repondre } from '@/lib/portail/route';

export const dynamic = 'force-dynamic';

/** Tableaux Google de l'espace, propositions, sources et modèles, et le tableur Aumatly à ouvrir par défaut. */
export async function GET() {
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  return json(await listerTableaux(contexte));
}

/** Nouveau tableau : `{ "nom", "prefill": { "kind": "vide" } | { "kind": "source", "source", "keepUpdated" } | { "kind": "modele", "templateId" } }`. */
export async function POST(request: Request) {
  if (!origineAutorisee(request)) return erreur('Origine refusée.', 403);
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  const analyse = creationTableauSchema.safeParse(await request.json().catch(() => null));
  if (!analyse.success) return erreur(analyse.error.issues[0]?.message ?? 'Tableau invalide.', 400);
  return repondre(await creerTableau(contexte, analyse.data), 201);
}
