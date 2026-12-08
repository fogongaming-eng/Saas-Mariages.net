import { contexteEquipe, erreur, json, nonConnecte, origineAutorisee } from '@/lib/portail/acces';
import { creerTache, filtreTachesSchema, listerTaches, nouvelleTacheSchema } from '@/lib/portail/taches';
import { repondre } from '@/lib/portail/route';

export const dynamic = 'force-dynamic';

/** Tâches : `?portee=moi` (celles que je réalise ou que j'ai envoyées, par défaut) ou `?portee=equipe`. */
export async function GET(request: Request) {
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  const { portee } = filtreTachesSchema.parse({ portee: new URL(request.url).searchParams.get('portee') ?? undefined });
  return json(await listerTaches(contexte, portee));
}

/** Nouvelle tâche : `{ "titre", "description", "personneId", "demandeId", "echeance": "2027-06-10", "dureeMinutes" }`. */
export async function POST(request: Request) {
  if (!origineAutorisee(request)) return erreur('Origine refusée.', 403);
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  const analyse = nouvelleTacheSchema.safeParse(await request.json().catch(() => null));
  if (!analyse.success) return erreur(analyse.error.issues[0]?.message ?? 'Tâche invalide.', 400);
  return repondre(await creerTache(contexte, analyse.data), 201);
}
