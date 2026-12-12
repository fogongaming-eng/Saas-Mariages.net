import { contexteEquipe, erreur, json, nonConnecte, origineAutorisee } from '@/lib/portail/acces';
import { enregistrerPrestation, listerPrestations, prestationSchema } from '@/lib/portail/devis';
import { repondre } from '@/lib/portail/route';

export const dynamic = 'force-dynamic';

/** La bibliothèque de prestations (onglet Tarifs relu à l'ouverture quand le tableur Aumatly est relié). */
export async function GET() {
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  return json(await listerPrestations(contexte));
}

/** Nouvelle prestation (propriétaire) : `{ nom, categorie, description, prix, unite, tva, dureeHeures, dureeMinutes, quantiteParDefaut, formules, options, conditions, fichiers }`. */
export async function POST(request: Request) {
  if (!origineAutorisee(request)) return erreur('Origine refusée.', 403);
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  const analyse = prestationSchema.safeParse(await request.json().catch(() => null));
  if (!analyse.success) return erreur(analyse.error.issues[0]?.message ?? 'Prestation invalide.', 400);
  return repondre(await enregistrerPrestation(contexte, analyse.data), 201);
}
