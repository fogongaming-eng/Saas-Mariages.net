import 'server-only';

import { createHash } from 'node:crypto';
import { z } from 'zod';
import { SHEET_SOURCES } from '@/lib/db/schema';
import type { ContexteEquipe } from '@/lib/portail/acces';
import type { Resultat } from '@/lib/portail/fiche';
import { GoogleConnectionError } from '@/lib/google/connection';
import { managedSheetIds, markSheetEditing, syncDataTabs } from '@/lib/google/data-sync';
import { GoogleDriveError } from '@/lib/google/drive-api';
import { googleErrorMessage, sheetErrorAction } from '@/lib/google/messages';
import { pullPrices } from '@/lib/google/price-sync';
import { googleSheetsForTeam } from '@/lib/google/sheets';
import { GoogleSheetsError } from '@/lib/google/spreadsheets';
import { WorkbookPayloadSchema, googleToUniver, payloadFromSnapshot, workbookRequests, type UniverWorkbook } from '@/lib/google/workbook';
import { E2E_EXISTING_SHEETS, E2E_MANAGED_SHEET_IDS, E2E_WORKBOOK, E2E_WORKBOOK_ID } from '@/lib/google/workbook-fixture';
import { WorkbookConflictError, loadWorkbook, saveWorkbook, workbookModifiedTime } from '@/lib/google/workbook-api';
import { SOURCE_LABELS } from '@/lib/sheets/sources';
import {
  TableError, acceptProposal, createTable, createTemplate, declineProposal, deleteTemplate, listTables, listTemplates, managedTableSheetIds,
  prefillSources, renameTable, sourceCounts, syncManagedTables, tableProposals, trashTable, updateTemplate, type Prefill,
} from '@/lib/sheets/tables';

// Tableur dans la nouvelle interface (refonte du 8 déc. 2026, remplace /dashboard/tableur) : les tableaux Google de
// l'espace (le tableur Aumatly, les tableaux tenus à jour, les autres), leur création, leur renommage et leur mise à la
// corbeille, et l'éditeur : le classeur s'ouvre ici et chaque modification est enregistrée dans Google Sheets. Les
// onglets tenus par Aumatly restent en lecture seule. Même logique que l'ancienne page (lib/sheets, lib/google).
// Décision du fondateur (8 déc. 2026) : aucun tableau prérempli ni ouvert d'office ; un nouveau tableau part vierge ou
// d'un modèle (les siens, qu'il crée depuis l'éditeur, modifie et supprime, ou une source d'Aumatly au même rang).

const ID_TABLEUR = /^[A-Za-z0-9_-]{10,200}$/;
// Tableur d'essai des tests de bout en bout (E2E_FIXTURES=1 seulement), comme l'ancienne page.
const essai = (id: string) => id === E2E_WORKBOOK_ID && process.env.E2E_FIXTURES === '1';
const RAFRAICHIR_MS = 1500;
const attendre = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function echec(cause: unknown, repli: string): string {
  if (cause instanceof TableError || cause instanceof GoogleConnectionError || cause instanceof GoogleSheetsError || cause instanceof GoogleDriveError) return cause.message;
  console.error('Tableur (portail)', cause instanceof Error ? cause.message : 'erreur inattendue');
  return repli;
}

/** Les tableaux de l'espace, les propositions, les sources et les modèles pour en créer un, et le tableur à ouvrir. */
export async function listerTableaux(contexte: Pick<ContexteEquipe, 'team' | 'role'>) {
  const teamId = contexte.team.id;
  const liste = await listTables(teamId);
  // Les modèles sont ceux de l'espace : consultables et modifiables même avant la liaison Google.
  if (!liste.linked) return { relie: false as const, tableaux: [], propositions: [], sources: [], modeles: await listTemplates(teamId), gerer: contexte.role === 'owner', avis: liste.notice };
  const compteurs = await sourceCounts(teamId);
  const [propositions, sources, modeles] = await Promise.all([tableProposals(teamId, compteurs), prefillSources(teamId, compteurs), listTemplates(teamId)]);
  return { relie: true as const, tableaux: liste.tables, propositions, sources, modeles, gerer: contexte.role === 'owner', avis: liste.notice };
}

/** Le classeur prêt pour l'éditeur (format Univer), après une mise à jour rapide des onglets tenus par Aumatly. */
export async function ouvrirTableau(contexte: Pick<ContexteEquipe, 'team'>, id: string): Promise<Resultat<{
  tableau: { id: string; titre: string; url: string; revision: string | null; tronque: boolean; classeur: UniverWorkbook; ongletsGeres: number[] };
}>> {
  const teamId = contexte.team.id;
  if (!ID_TABLEUR.test(id)) return { ok: false, erreur: 'Tableau introuvable.', statut: 400 };
  if (essai(id)) {
    return { ok: true, tableau: { id, titre: 'Tableur d’essai', url: 'https://docs.google.com/spreadsheets', revision: null, tronque: false, classeur: googleToUniver(E2E_WORKBOOK), ongletsGeres: E2E_MANAGED_SHEET_IDS } };
  }
  if (id === E2E_WORKBOOK_ID) return { ok: false, erreur: 'Tableau introuvable.', statut: 404 };
  try {
    const [aumatly, onglets, tableaux] = await Promise.all([googleSheetsForTeam(teamId), managedSheetIds(teamId, id), managedTableSheetIds(teamId, id)]);
    const geres = [...new Set([...onglets, ...tableaux])];
    if (aumatly.some((classeur) => classeur.spreadsheetId === id)) await Promise.race([syncDataTabs(teamId), attendre(RAFRAICHIR_MS)]);
    else if (tableaux.length) await Promise.race([syncManagedTables(teamId), attendre(RAFRAICHIR_MS)]);
    const charge = await loadWorkbook(teamId, id);
    return { ok: true, tableau: { id, titre: charge.title, url: charge.url, revision: charge.revision, tronque: charge.truncated, classeur: charge.workbook, ongletsGeres: geres } };
  } catch (cause) {
    const action = sheetErrorAction(cause);
    return { ok: false, erreur: googleErrorMessage(cause, 'Google Sheets', 'Ce tableau n’a pas pu être ouvert.'), statut: action === 'reconnect' ? 400 : action === 'list' ? 404 : 502 };
  }
}

export const enregistrementSchema = z.object({
  spreadsheetId: z.string().regex(ID_TABLEUR),
  revision: z.string().max(100).nullable(),
  knownSheetIds: z.array(z.number().int().min(0)).max(500).default([]),
  // Instantané du classeur (workbook.save() d'Univer) et formules relues cellule par cellule.
  snapshot: z.custom<UniverWorkbook>((valeur) => typeof valeur === 'object' && valeur !== null && Array.isArray((valeur as UniverWorkbook).sheetOrder)),
  formulas: z.record(z.string(), z.array(z.array(z.string()))).default({}),
  empreinte: z.string().max(64).nullable().optional(),
  // Aperçu seulement : l'empreinte du contenu affiché à l'ouverture, sans rien envoyer à Google (repère de l'éditeur).
  apercu: z.boolean().optional(),
});

const empreinteDe = (feuilles: unknown) => createHash('sha256').update(JSON.stringify(feuilles)).digest('hex').slice(0, 40);

/**
 * Enregistre dans Google Sheets le classeur modifié dans Aumatly : la préparation (payloadFromSnapshot) et l'envoi sont
 * ceux de l'ancienne page. Rien n'est envoyé si le contenu n'a pas changé depuis le dernier enregistrement (empreinte).
 */
export async function enregistrerTableau(contexte: Pick<ContexteEquipe, 'team'>, entree: z.infer<typeof enregistrementSchema>, plusTard: (tache: () => Promise<unknown>) => void) {
  const teamId = contexte.team.id;
  const prepare = WorkbookPayloadSchema.safeParse(payloadFromSnapshot(entree.snapshot, entree.formulas, entree.spreadsheetId, entree.revision, entree.knownSheetIds));
  if (!prepare.success) return { ok: false as const, erreur: prepare.error.issues[0]?.message ?? 'Le contenu du tableur est invalide.', statut: 400 };
  const empreinte = empreinteDe(prepare.data.sheets);
  if (entree.apercu || (entree.empreinte && entree.empreinte === empreinte)) {
    return { ok: true as const, inchange: true, empreinte, revision: entree.revision, enregistreLe: null, onglets: [] };
  }
  if (essai(entree.spreadsheetId)) {
    // Préparé exactement comme pour Google, sans l'envoyer.
    let suivant = 1_000;
    const { sheets } = workbookRequests(prepare.data, E2E_EXISTING_SHEETS, () => suivant++, { protectedSheetIds: E2E_MANAGED_SHEET_IDS });
    return { ok: true as const, inchange: false, empreinte, revision: entree.revision, enregistreLe: new Date().toISOString(), onglets: sheets };
  }
  try {
    const [onglets, tableaux] = await Promise.all([managedSheetIds(teamId, entree.spreadsheetId), managedTableSheetIds(teamId, entree.spreadsheetId)]);
    const aumatly = await markSheetEditing(teamId, entree.spreadsheetId);
    const { revision, sheets } = await saveWorkbook(teamId, prepare.data, { protectedSheetIds: [...new Set([...onglets, ...tableaux])] });
    // L'onglet Tarifs a peut-être changé : le catalogue des devis est relu juste après.
    if (aumatly) plusTard(() => pullPrices(teamId));
    return { ok: true as const, inchange: false, empreinte, revision, enregistreLe: new Date().toISOString(), onglets: sheets };
  } catch (cause) {
    if (cause instanceof WorkbookConflictError) return { ok: false as const, erreur: cause.message, conflit: true, statut: 409 };
    if (cause instanceof GoogleConnectionError || cause instanceof GoogleSheetsError) return { ok: false as const, erreur: cause.message, statut: 502 };
    console.error('Tableur Google (portail)', 'enregistrement impossible');
    return { ok: false as const, erreur: 'L’enregistrement dans Google Sheets n’a pas abouti. Vos modifications restent affichées : réessayez.', statut: 502 };
  }
}

/** Dernière modification du tableau dans Google : l'éditeur se recharge s'il a changé ailleurs (et rien n'est en attente). */
export async function tableauModifieLe(contexte: Pick<ContexteEquipe, 'team'>, id: string): Promise<string | null> {
  if (!ID_TABLEUR.test(id) || essai(id)) return null;
  return workbookModifiedTime(contexte.team.id, id).catch(() => null);
}

export const creationTableauSchema = z.object({
  nom: z.string().trim().max(120).default(''),
  prefill: z.union([
    z.object({ kind: z.literal('vide') }),
    z.object({ kind: z.literal('source'), source: z.enum(SHEET_SOURCES), keepUpdated: z.boolean().default(false) }),
    z.object({ kind: z.literal('modele'), templateId: z.number().int().positive() }),
  ]).default({ kind: 'vide' }),
});

/** Nouveau tableau dans Google Drive (dossier « Aumatly »), vide, rempli depuis une source d'Aumatly ou depuis un modèle. */
export async function creerTableau(contexte: Pick<ContexteEquipe, 'team'>, entree: z.infer<typeof creationTableauSchema>): Promise<Resultat<{ id: string }>> {
  try {
    return { ok: true, id: await createTable(contexte.team.id, { name: entree.nom, prefill: entree.prefill as Prefill }) };
  } catch (cause) {
    return { ok: false, erreur: echec(cause, 'Google n’a pas créé le tableau. Réessayez dans un instant.'), statut: 400 };
  }
}

export const propositionSchema = z.object({ source: z.enum(SHEET_SOURCES), accepter: z.boolean() });

/** Une proposition d'Aumatly (« Suivi des clients »…) : créer le tableau tenu à jour, ou ne plus la proposer. Propriétaire seulement. */
export async function repondreProposition(contexte: Pick<ContexteEquipe, 'team' | 'role'>, entree: z.infer<typeof propositionSchema>): Promise<Resultat<{ id: string | null; message: string }>> {
  if (contexte.role !== 'owner') return { ok: false, erreur: 'Seul le propriétaire de l’espace peut répondre à cette proposition.', statut: 403 };
  if (!entree.accepter) {
    await declineProposal(contexte.team.id, entree.source);
    return { ok: true, id: null, message: 'C’est noté : Aumatly ne le proposera plus.' };
  }
  try {
    const id = await acceptProposal(contexte.team.id, entree.source);
    return { ok: true, id, message: `Tableau « ${SOURCE_LABELS[entree.source].title} » créé : il se met à jour tout seul.` };
  } catch (cause) {
    return { ok: false, erreur: echec(cause, 'Google n’a pas créé le tableau. Réessayez dans un instant.'), statut: 400 };
  }
}

export const renommageTableauSchema = z.object({ nom: z.string().trim().min(1, 'Donnez un nom.').max(120) });

export async function renommerTableau(contexte: Pick<ContexteEquipe, 'team'>, id: string, nom: string): Promise<Resultat> {
  try {
    await renameTable(contexte.team.id, id, nom);
    return { ok: true };
  } catch (cause) {
    return { ok: false, erreur: echec(cause, 'Le tableau n’a pas pu être renommé. Réessayez dans un instant.'), statut: 400 };
  }
}

/** Dans la corbeille de Google Drive (récupérable pendant 30 jours). Propriétaire seulement. */
export async function corbeilleTableau(contexte: Pick<ContexteEquipe, 'team' | 'role'>, id: string): Promise<Resultat> {
  if (contexte.role !== 'owner') return { ok: false, erreur: 'Seul le propriétaire de l’espace peut supprimer un tableau.', statut: 403 };
  try {
    await trashTable(contexte.team.id, id);
    return { ok: true };
  } catch (cause) {
    return { ok: false, erreur: echec(cause, 'Le tableau n’a pas pu être supprimé. Réessayez dans un instant.'), statut: 400 };
  }
}

export const modeleSchema = z.object({ nom: z.string().trim().min(1, 'Donnez un nom au modèle.').max(80), colonnes: z.string().trim().min(1, 'Indiquez les colonnes.').max(2000) });

export async function creerModele(contexte: Pick<ContexteEquipe, 'team'>, entree: z.infer<typeof modeleSchema>): Promise<Resultat<{ modele: { id: number; name: string; columns: string[] } }>> {
  try {
    return { ok: true, modele: await createTemplate(contexte.team.id, { name: entree.nom, columns: entree.colonnes }) };
  } catch (cause) {
    return { ok: false, erreur: echec(cause, 'Le modèle n’a pas pu être enregistré.'), statut: 400 };
  }
}

/** Modifier un modèle de l'espace (nom, colonnes), depuis la liste des modèles. */
export async function modifierModele(contexte: Pick<ContexteEquipe, 'team'>, id: number, entree: z.infer<typeof modeleSchema>): Promise<Resultat<{ modele: { id: number; name: string; columns: string[] } }>> {
  try {
    return { ok: true, modele: await updateTemplate(contexte.team.id, id, { name: entree.nom, columns: entree.colonnes }) };
  } catch (cause) {
    return { ok: false, erreur: echec(cause, 'Le modèle n’a pas pu être modifié.'), statut: cause instanceof TableError && /n’existe plus/.test(cause.message) ? 404 : 400 };
  }
}

export async function supprimerModele(contexte: Pick<ContexteEquipe, 'team'>, id: number): Promise<Resultat> {
  await deleteTemplate(contexte.team.id, id);
  return { ok: true };
}
