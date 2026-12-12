import { contexteEquipe, erreur, nonConnecte, origineAutorisee } from '@/lib/portail/acces';
import { evenementGoogleSchema, modificationGoogleSchema, modifierEvenementGoogle, supprimerEvenementGoogle } from '@/lib/portail/agenda';
import { repondre } from '@/lib/portail/route';

export const dynamic = 'force-dynamic';

/** Modifier un événement Google : `{ compteId, evenementId, titre, jour, debut, fin, lieu }`. */
export async function PATCH(request: Request) {
  if (!origineAutorisee(request)) return erreur('Origine refusée.', 403);
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  const analyse = modificationGoogleSchema.safeParse(await request.json().catch(() => null));
  if (!analyse.success) return erreur(analyse.error.issues[0]?.message ?? 'Événement invalide.', 400);
  return repondre(await modifierEvenementGoogle(contexte, analyse.data));
}

/** Supprimer un événement Google : `{ compteId, evenementId }`. */
export async function DELETE(request: Request) {
  if (!origineAutorisee(request)) return erreur('Origine refusée.', 403);
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  const analyse = evenementGoogleSchema.safeParse(await request.json().catch(() => null));
  if (!analyse.success) return erreur(analyse.error.issues[0]?.message ?? 'Événement invalide.', 400);
  return repondre(await supprimerEvenementGoogle(contexte, analyse.data));
}
