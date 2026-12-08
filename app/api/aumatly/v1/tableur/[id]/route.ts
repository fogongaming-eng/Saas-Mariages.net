import { after } from 'next/server';
import { contexteEquipe, erreur, json, nonConnecte, origineAutorisee } from '@/lib/portail/acces';
import { corbeilleTableau, enregistrementSchema, enregistrerTableau, ouvrirTableau, renommageTableauSchema, renommerTableau } from '@/lib/portail/tableur';
import { repondre } from '@/lib/portail/route';

export const dynamic = 'force-dynamic';

type Parametres = { params: Promise<{ id: string }> };

/** Le classeur prêt pour l'éditeur (format Univer) et ses onglets tenus par Aumatly (lecture seule). */
export async function GET(_request: Request, { params }: Parametres) {
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  return repondre(await ouvrirTableau(contexte, (await params).id));
}

/** Enregistre le classeur modifié : `{ spreadsheetId, revision, knownSheetIds, snapshot, formulas, empreinte }`. */
export async function PUT(request: Request, { params }: Parametres) {
  if (!origineAutorisee(request)) return erreur('Origine refusée.', 403);
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  const analyse = enregistrementSchema.safeParse(await request.json().catch(() => null));
  if (!analyse.success) return erreur(analyse.error.issues[0]?.message ?? 'Contenu du tableur invalide.', 400);
  if (analyse.data.spreadsheetId !== (await params).id) return erreur('Tableau incohérent.', 400);
  const resultat = await enregistrerTableau(contexte, analyse.data, (tache) => after(tache));
  if (!resultat.ok) return json({ erreur: resultat.erreur, ...('conflit' in resultat ? { conflit: true } : {}) }, resultat.statut);
  return json(resultat);
}

/** Renommer : `{ "nom": "…" }`. */
export async function PATCH(request: Request, { params }: Parametres) {
  if (!origineAutorisee(request)) return erreur('Origine refusée.', 403);
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  const analyse = renommageTableauSchema.safeParse(await request.json().catch(() => null));
  if (!analyse.success) return erreur(analyse.error.issues[0]?.message ?? 'Nom invalide.', 400);
  return repondre(await renommerTableau(contexte, (await params).id, analyse.data.nom));
}

/** Dans la corbeille de Google Drive (récupérable 30 jours), propriétaire seulement. */
export async function DELETE(request: Request, { params }: Parametres) {
  if (!origineAutorisee(request)) return erreur('Origine refusée.', 403);
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  return repondre(await corbeilleTableau(contexte, (await params).id));
}
