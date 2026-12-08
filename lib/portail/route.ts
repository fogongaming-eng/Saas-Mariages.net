import 'server-only';

import type { NextResponse } from 'next/server';
import type { z } from 'zod';
import { contexteEquipe, erreur, identifiant, json, nonConnecte, origineAutorisee, type ContexteEquipe } from '@/lib/portail/acces';
import type { Resultat } from '@/lib/portail/fiche';

// Préambule commun des routes de modification du portail : origine d'une page d'Aumatly, session et espace,
// identifiant de la demande, corps JSON validé par zod. Les erreurs sont rendues telles que l'interface les affiche.

type Pret<T> = { contexte: ContexteEquipe; id: number; entree: T };

export async function preparer<T = undefined>(
  request: Request,
  params: Promise<{ id: string }>,
  schema?: z.ZodType<T>,
): Promise<{ reponse: NextResponse } | Pret<T>> {
  if (request.method !== 'GET' && !origineAutorisee(request)) return { reponse: erreur('Origine refusée.', 403) };
  const contexte = await contexteEquipe();
  if (!contexte) return { reponse: nonConnecte() };
  const id = identifiant((await params).id);
  if (!id) return { reponse: erreur('Identifiant invalide.', 400) };
  if (!schema) return { contexte, id, entree: undefined as T };
  const corps = await request.json().catch(() => null);
  const analyse = schema.safeParse(corps);
  if (!analyse.success) return { reponse: erreur(analyse.error.issues[0]?.message ?? 'Données invalides.', 400) };
  return { contexte, id, entree: analyse.data };
}

/** Résultat d'un service du portail en réponse HTTP. */
export function repondre(resultat: Resultat, statutReussite = 200): NextResponse {
  if (!resultat.ok) return json({ erreur: resultat.erreur, ...(resultat.quota ? { quota: true } : {}) }, resultat.statut ?? 400);
  const { ok: _ok, ...donnees } = resultat;
  return json(donnees, statutReussite);
}
