import 'server-only';

import { z } from 'zod';
import type { ContexteEquipe } from '@/lib/portail/acces';
import type { Resultat } from '@/lib/portail/fiche';
import {
  folderPath, getIndexStatus, getIndexedItem, indexCreatedFile, listIndexFolder, refreshDriveIndexIfStale, removeIndexedFile,
  renameIndexedFile, searchIndex, syncDriveIndex,
} from '@/lib/drive/index-service';
import { driveErrorMessage } from '@/lib/drive/messages';
import { createDriveLibraryFile, createDriveLibraryFolder, renameDriveLibraryFile, trashDriveLibraryFile } from '@/lib/google/drive';
import { googleSheetsForTeam } from '@/lib/google/sheets';
import { GoogleConnectionError, googleAccessForTeam } from '@/lib/google/connection';

// Fichiers dans la nouvelle interface (refonte du 8 déc. 2026, remplace /dashboard/fichiers) : le Google Drive du
// prestataire, lu depuis l'index d'Aumatly (dossiers, fil d'Ariane, recherche dans les noms et le texte), avec création
// de dossiers, documents et tableurs, renommage et suppression à sa demande. Toute action vérifie d'abord que le fichier
// est dans l'index de l'espace connecté.

const ID_GOOGLE = /^[A-Za-z0-9_-]{10,200}$/;
const DOC = 'application/vnd.google-apps.document';
const TABLEUR = 'application/vnd.google-apps.spreadsheet';

export const dossierSchema = z.object({
  dossier: z.string().regex(ID_GOOGLE).nullable().catch(null),
  q: z.string().trim().max(100).catch(''),
});

async function googleRelie(teamId: number) {
  try {
    await googleAccessForTeam(teamId, 'drive');
    return true;
  } catch (cause) {
    if (cause instanceof GoogleConnectionError) return false;
    throw cause;
  }
}

/** Un dossier (ou la racine), son chemin et l'état de l'index ; une recherche remplace le dossier quand `q` est posé. */
export async function listerFichiers(teamId: number, filtre: z.infer<typeof dossierSchema>) {
  const [etat, relie] = await Promise.all([getIndexStatus(teamId), googleRelie(teamId)]);
  const recherche = filtre.q.length >= 2;
  const [elements, chemin] = await Promise.all([
    recherche ? searchIndex(teamId, filtre.q) : listIndexFolder(teamId, filtre.dossier),
    !recherche && filtre.dossier ? folderPath(teamId, filtre.dossier) : Promise.resolve([]),
  ]);
  return { relie, etat, dossier: recherche ? null : filtre.dossier, recherche: recherche ? filtre.q : '', chemin, elements };
}

/** Relit le Drive (complet la première fois, sinon les changements) en arrière-plan ; l'état dit quand c'est fini. */
export async function synchroniserFichiers(contexte: Pick<ContexteEquipe, 'team'>, plusTard: (tache: () => Promise<unknown>) => void): Promise<Resultat> {
  if (!(await googleRelie(contexte.team.id))) return { ok: false, erreur: 'Reliez Google (Drive) pour lire vos fichiers.', statut: 400 };
  const etat = await getIndexStatus(contexte.team.id);
  plusTard(async () => {
    try {
      if (etat.needsFullSync) await syncDriveIndex(contexte.team.id, { full: true });
      else await refreshDriveIndexIfStale(contexte.team.id, 0);
    } catch (cause) {
      console.error('Lecture du Drive (portail)', cause instanceof Error ? cause.message : 'erreur inattendue');
    }
  });
  return { ok: true };
}

export const creationSchema = z.object({
  type: z.enum(['dossier', 'document', 'tableur']),
  nom: z.string().trim().min(1, 'Donnez un nom.').max(200),
  dossier: z.string().regex(ID_GOOGLE).nullable().optional(),
});

export async function creerFichier(contexte: Pick<ContexteEquipe, 'team'>, entree: z.infer<typeof creationSchema>): Promise<Resultat<{ id: string | null }>> {
  const teamId = contexte.team.id;
  if (entree.dossier && !(await getIndexedItem(teamId, entree.dossier))) return { ok: false, erreur: 'Ce dossier n’est pas dans votre Drive.', statut: 404 };
  try {
    const cree = entree.type === 'dossier'
      ? await createDriveLibraryFolder(teamId, entree.nom, entree.dossier ?? undefined)
      : await createDriveLibraryFile(teamId, entree.nom, entree.type === 'document' ? DOC : TABLEUR, entree.dossier ?? undefined);
    if (cree?.id) await indexCreatedFile(teamId, cree as never, entree.dossier ?? null);
    return { ok: true, id: cree?.id ?? null };
  } catch (cause) {
    return { ok: false, erreur: driveErrorMessage(cause, 'Création impossible.'), statut: cause instanceof GoogleConnectionError ? 400 : 502 };
  }
}

export const renommageSchema = z.object({ nom: z.string().trim().min(1, 'Donnez un nom.').max(200) });

async function fichierDeLEspace(teamId: number, id: string) {
  if (!ID_GOOGLE.test(id)) return null;
  return getIndexedItem(teamId, id);
}

export async function renommerFichier(contexte: Pick<ContexteEquipe, 'team'>, id: string, nom: string): Promise<Resultat> {
  const teamId = contexte.team.id;
  if (!(await fichierDeLEspace(teamId, id))) return { ok: false, erreur: 'Ce fichier n’est pas dans votre Drive.', statut: 404 };
  try {
    await renameDriveLibraryFile(teamId, id, nom);
    await renameIndexedFile(teamId, id, nom);
    return { ok: true };
  } catch (cause) {
    return { ok: false, erreur: driveErrorMessage(cause, 'Renommage impossible.'), statut: 502 };
  }
}

/** Dans la corbeille de Google Drive (récupérable 30 jours, décision du fondateur du 8 déc. 2026), jamais effacé d'ici. */
export async function supprimerFichier(contexte: Pick<ContexteEquipe, 'team'>, id: string): Promise<Resultat> {
  const teamId = contexte.team.id;
  if (!(await fichierDeLEspace(teamId, id))) return { ok: false, erreur: 'Ce fichier n’est pas dans votre Drive.', statut: 404 };
  if ((await googleSheetsForTeam(teamId)).some((classeur) => classeur.spreadsheetId === id)) {
    return { ok: false, erreur: 'Le tableur Aumatly porte vos tarifs et vos devis : il ne se supprime pas d’ici.', statut: 400 };
  }
  try {
    await trashDriveLibraryFile(teamId, id);
    await removeIndexedFile(teamId, id);
    return { ok: true };
  } catch (cause) {
    return { ok: false, erreur: driveErrorMessage(cause, 'Suppression impossible.'), statut: 502 };
  }
}
