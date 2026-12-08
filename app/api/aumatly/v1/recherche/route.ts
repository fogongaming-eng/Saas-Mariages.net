import { contexteEquipe, json, nonConnecte } from '@/lib/portail/acces';
import { rechercheSchema, rechercher } from '@/lib/portail/recherche';

export const dynamic = 'force-dynamic';

/** Recherche dans l'espace : `?q=` (100 caractères au plus) ; clients, devis, tâches, prestations, réglages. */
export async function GET(request: Request) {
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  const { q } = rechercheSchema.parse({ q: new URL(request.url).searchParams.get('q') ?? '' });
  return json(await rechercher(contexte, q));
}
