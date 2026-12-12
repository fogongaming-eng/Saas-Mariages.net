import { contexteEquipe, json, nonConnecte } from '@/lib/portail/acces';
import { bibliothequeSchema, listerBibliotheque } from '@/lib/portail/bibliotheque';

export const dynamic = 'force-dynamic';

/**
 * Bibliothèque de l'espace : devis, contrats, rapports et fichiers de l'index Drive, avec vue d'ensemble.
 * Filtres : `?q=` (100 caractères au plus), `nature`, `origine`, `client` (demande), `periode` (7j, 30j, 12m, tout),
 * `attente=1` ; une valeur inconnue est ignorée.
 */
export async function GET(request: Request) {
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  const parametres = new URL(request.url).searchParams;
  const filtre = bibliothequeSchema.parse({
    q: parametres.get('q') ?? '',
    nature: parametres.get('nature'),
    origine: parametres.get('origine'),
    client: parametres.get('client'),
    periode: parametres.get('periode') ?? undefined,
    attente: parametres.get('attente') ?? undefined,
  });
  return json(await listerBibliotheque(contexte, filtre));
}
