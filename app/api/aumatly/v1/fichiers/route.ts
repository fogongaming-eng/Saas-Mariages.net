import { contexteEquipe, erreur, json, nonConnecte, origineAutorisee } from '@/lib/portail/acces';
import { creationSchema, creerFichier, dossierSchema, listerFichiers } from '@/lib/portail/fichiers';
import { repondre } from '@/lib/portail/route';

export const dynamic = 'force-dynamic';

/** Fichiers du Drive de l'espace : `?dossier=<id Google>` (racine sans), ou `?q=…` pour chercher. */
export async function GET(request: Request) {
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  const params = new URL(request.url).searchParams;
  return json(await listerFichiers(contexte.team.id, dossierSchema.parse({ dossier: params.get('dossier'), q: params.get('q') ?? '' })));
}

/** Nouveau dossier, document ou tableur : `{ "type": "dossier" | "document" | "tableur", "nom", "dossier" }`. */
export async function POST(request: Request) {
  if (!origineAutorisee(request)) return erreur('Origine refusée.', 403);
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  const analyse = creationSchema.safeParse(await request.json().catch(() => null));
  if (!analyse.success) return erreur(analyse.error.issues[0]?.message ?? 'Création invalide.', 400);
  return repondre(await creerFichier(contexte, analyse.data), 201);
}
