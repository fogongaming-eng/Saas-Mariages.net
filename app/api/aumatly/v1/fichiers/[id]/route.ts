import { contexteEquipe, erreur, nonConnecte, origineAutorisee } from '@/lib/portail/acces';
import { renommageSchema, renommerFichier, supprimerFichier } from '@/lib/portail/fichiers';
import { repondre } from '@/lib/portail/route';

export const dynamic = 'force-dynamic';

type Parametres = { params: Promise<{ id: string }> };

/** Renommer : `{ "nom": "…" }` (identifiant Google du fichier dans l'adresse). */
export async function PATCH(request: Request, { params }: Parametres) {
  if (!origineAutorisee(request)) return erreur('Origine refusée.', 403);
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  const analyse = renommageSchema.safeParse(await request.json().catch(() => null));
  if (!analyse.success) return erreur(analyse.error.issues[0]?.message ?? 'Nom invalide.', 400);
  return repondre(await renommerFichier(contexte, (await params).id, analyse.data.nom));
}

/** Supprimer de Google Drive (définitif), après confirmation dans l'interface. */
export async function DELETE(request: Request, { params }: Parametres) {
  if (!origineAutorisee(request)) return erreur('Origine refusée.', 403);
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  return repondre(await supprimerFichier(contexte, (await params).id));
}
