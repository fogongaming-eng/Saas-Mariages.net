import { contexteEquipe, erreur, nonConnecte, origineAutorisee } from '@/lib/portail/acces';
import { envoiProductionSchema, envoyerProduction, propositionProductionSchema, proposerProduction } from '@/lib/portail/taches';
import { repondre } from '@/lib/portail/route';

export const dynamic = 'force-dynamic';

/**
 * Production d'un devis : `{ "devisId" }` seul → liste des recettes proposée (rien n'est créé) ;
 * `{ "demandeId", "devisId", "echeance", "taches": [{ "titre", "description", "personneId" }] }` → tâches envoyées.
 */
export async function POST(request: Request) {
  if (!origineAutorisee(request)) return erreur('Origine refusée.', 403);
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  const corps = await request.json().catch(() => null);
  if (corps && typeof corps === 'object' && 'taches' in corps) {
    const envoi = envoiProductionSchema.safeParse(corps);
    if (!envoi.success) return erreur(envoi.error.issues[0]?.message ?? 'Liste de tâches invalide.', 400);
    return repondre(await envoyerProduction(contexte, envoi.data), 201);
  }
  const proposition = propositionProductionSchema.safeParse(corps);
  if (!proposition.success) return erreur('Devis invalide.', 400);
  return repondre(await proposerProduction(contexte, proposition.data.devisId));
}
