import { contexteEquipe, erreur, json, nonConnecte, origineAutorisee } from '@/lib/portail/acces';
import { creerEvenement, lireAgenda, nouvelEvenementSchema } from '@/lib/portail/agenda';
import { repondre } from '@/lib/portail/route';

export const dynamic = 'force-dynamic';

/** Mariages, dates bloquées et événements Google Agenda du mois : `?mois=2026-12` (sinon le mois en cours à Paris). */
export async function GET(request: Request) {
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  return json(await lireAgenda(contexte, new URL(request.url).searchParams.get('mois')));
}

/** Nouvel événement : `{ titre, type: "rdv" | "mariage" | "bloquee", jour, debut, fin, lieu, notes, cle, compteId }`. */
export async function POST(request: Request) {
  if (!origineAutorisee(request)) return erreur('Origine refusée.', 403);
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  const analyse = nouvelEvenementSchema.safeParse(await request.json().catch(() => null));
  if (!analyse.success) return erreur(analyse.error.issues[0]?.message ?? 'Événement invalide.', 400);
  return repondre(await creerEvenement(contexte, analyse.data), 201);
}
