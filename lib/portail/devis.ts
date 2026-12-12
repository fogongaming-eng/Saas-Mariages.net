import 'server-only';

import { and, desc, eq, ne } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/lib/db/drizzle';
import { leads, quotes, type PriceAttachment, type PriceItem, type Quote } from '@/lib/db/schema';
import type { ContexteEquipe } from '@/lib/portail/acces';
import type { Resultat } from '@/lib/portail/fiche';
import { indexCreatedFile } from '@/lib/drive/index-service';
import { GoogleConnectionError, googleAccessForTeam } from '@/lib/google/connection';
import { GoogleDriveError, driveFileUrl, ensureDriveFolder, uploadDriveFile } from '@/lib/google/drive-api';
import { pullPrices, type PriceSyncState } from '@/lib/google/price-sync';
import { googleSheetsForTeam } from '@/lib/google/sheets';
import { GoogleSheetsError } from '@/lib/google/spreadsheets';
import { updateLeadStatus } from '@/lib/leads/service';
import { UNITS, VAT_RATES } from '@/lib/prestations/schema';
import { PrestationError, categoriesOf, duplicatePrestation, listPrestations, removePrestation, savePrestation } from '@/lib/prestations/service';

// Devis et contrats dans la nouvelle interface (refonte du 12 déc. 2026, remplace /dashboard/tarifs et
// /dashboard/contrats) : la bibliothèque de prestations (prix du prestataire, jamais de l'IA ; l'onglet Tarifs du
// tableur Aumatly relu à l'ouverture), et les contrats (devis signés, montant, acompte reçu saisi par le prestataire).
// Même logique que l'ancienne page (lib/prestations, lib/google/price-sync, lib/leads).

const SEULEMENT_PROPRIETAIRE = 'Seul le propriétaire de l’espace peut modifier la bibliothèque de prestations.';
const attendre = (ms: number) => new Promise<null>((resolve) => setTimeout(() => resolve(null), ms));
const RELECTURE_MS = 1200;

function echec(cause: unknown, repli: string): string {
  if (cause instanceof PrestationError || cause instanceof GoogleConnectionError || cause instanceof GoogleSheetsError || cause instanceof GoogleDriveError) return cause.message;
  console.error('Prestations (portail)', cause instanceof Error ? cause.message : 'erreur inattendue');
  return repli;
}

const prestationVue = (item: PriceItem) => ({
  id: item.id,
  nom: item.name,
  categorie: item.category,
  description: item.description,
  prixCentimes: item.priceCents,
  unite: item.unit,
  tva: item.vatRate,
  dureeMinutes: item.durationMinutes,
  quantiteParDefaut: item.defaultQuantity,
  formules: item.variants.map((extra) => ({ nom: extra.name, prixCentimes: extra.priceCents })),
  options: item.options.map((extra) => ({ nom: extra.name, prixCentimes: extra.priceCents })),
  conditions: item.conditions,
  fichiers: item.attachments,
});
export type PrestationVue = ReturnType<typeof prestationVue>;

/** La bibliothèque, après une relecture rapide de l'onglet Tarifs (1,2 s au plus, sinon elle finit en arrière-plan). */
export async function listerPrestations(contexte: Pick<ContexteEquipe, 'team' | 'role'>) {
  const teamId = contexte.team.id;
  const [classeurs, synchro] = await Promise.all([
    googleSheetsForTeam(teamId),
    Promise.race<PriceSyncState | null>([pullPrices(teamId, { maxAgeMs: 60_000 }).catch(() => null), attendre(RELECTURE_MS)]),
  ]);
  const prestations = await listPrestations(teamId);
  return {
    gerer: contexte.role === 'owner',
    relie: classeurs.length > 0,
    synchro: synchro
      ? synchro.status === 'synced'
        ? { etat: 'synchronise' as const, le: synchro.at, problemes: synchro.problems.slice(0, 8) }
        : synchro.status === 'error'
          ? { etat: 'erreur' as const, message: synchro.message }
          : null
      : null,
    categories: categoriesOf(prestations),
    unites: [...UNITS],
    tauxTva: [...VAT_RATES],
    prestations: prestations.map(prestationVue),
  };
}

const extra = z.object({ nom: z.string(), prix: z.union([z.string(), z.number()]) });
export const prestationSchema = z.object({
  nom: z.string(),
  categorie: z.string().default(''),
  description: z.string().default(''),
  prix: z.union([z.string(), z.number()]),
  unite: z.string(),
  tva: z.union([z.string(), z.number()]),
  dureeHeures: z.union([z.string(), z.number()]).default(''),
  dureeMinutes: z.union([z.string(), z.number()]).default(''),
  quantiteParDefaut: z.union([z.string(), z.number()]).default(''),
  formules: z.array(extra).max(20).default([]),
  options: z.array(extra).max(30).default([]),
  conditions: z.string().default(''),
  fichiers: z.array(z.object({ name: z.string(), url: z.string(), driveFileId: z.string().optional(), mimeType: z.string().optional() })).max(10).default([]),
});

/** « Nouvelle prestation » ou « Modifier » : toute la fiche, validée par le schéma de la bibliothèque. Propriétaire. */
export async function enregistrerPrestation(contexte: Pick<ContexteEquipe, 'team' | 'role'>, entree: z.infer<typeof prestationSchema>, id?: number): Promise<Resultat<{ id: number; message: string }>> {
  if (contexte.role !== 'owner') return { ok: false, erreur: SEULEMENT_PROPRIETAIRE, statut: 403 };
  try {
    const enregistree = await savePrestation(contexte.team.id, {
      name: entree.nom, category: entree.categorie, description: entree.description, price: String(entree.prix), unit: entree.unite,
      vatRate: entree.tva, durationHours: String(entree.dureeHeures), durationMinutes: String(entree.dureeMinutes),
      defaultQuantity: String(entree.quantiteParDefaut),
      variants: entree.formules.map((formule) => ({ name: formule.nom, price: formule.prix })),
      options: entree.options.map((option) => ({ name: option.nom, price: option.prix })),
      conditions: entree.conditions, attachments: entree.fichiers,
    }, id);
    return { ok: true, id: enregistree, message: id ? 'Prestation enregistrée.' : 'Prestation ajoutée à la bibliothèque.' };
  } catch (cause) {
    return { ok: false, erreur: echec(cause, 'La prestation n’a pas pu être enregistrée. Réessayez dans un instant.'), statut: cause instanceof PrestationError && /n’existe plus/.test(cause.message) ? 404 : 400 };
  }
}

export async function dupliquerPrestation(contexte: Pick<ContexteEquipe, 'team' | 'role'>, id: number): Promise<Resultat<{ id: number; message: string }>> {
  if (contexte.role !== 'owner') return { ok: false, erreur: SEULEMENT_PROPRIETAIRE, statut: 403 };
  try {
    return { ok: true, id: await duplicatePrestation(contexte.team.id, id), message: 'Copie créée : ajustez-la puis enregistrez.' };
  } catch (cause) {
    return { ok: false, erreur: echec(cause, 'La prestation n’a pas pu être dupliquée. Réessayez dans un instant.'), statut: cause instanceof PrestationError ? 404 : 400 };
  }
}

/** Retirer : la prestation quitte la bibliothèque (et l'onglet Tarifs) ; les devis déjà faits la gardent. Propriétaire. */
export async function retirerPrestation(contexte: Pick<ContexteEquipe, 'team' | 'role'>, id: number): Promise<Resultat<{ message: string }>> {
  if (contexte.role !== 'owner') return { ok: false, erreur: SEULEMENT_PROPRIETAIRE, statut: 403 };
  try {
    await removePrestation(contexte.team.id, id);
    return { ok: true, message: 'Prestation retirée de la bibliothèque.' };
  } catch (cause) {
    return { ok: false, erreur: echec(cause, 'La prestation n’a pas pu être retirée. Réessayez dans un instant.'), statut: cause instanceof PrestationError ? 404 : 400 };
  }
}

const TAILLE_MAX = 7 * 1024 * 1024;
const FORMATS = /^(image\/(png|jpe?g|webp|gif|heic|heif)|application\/pdf|application\/vnd\.openxmlformats-officedocument\.[a-z.]+|application\/msword|application\/vnd\.ms-excel|text\/plain)$/;

/** Une image ou un document de la prestation : envoyé dans le Drive (« Aumatly › Prestations »), puis joint. Propriétaire. */
export async function envoyerFichierPrestation(contexte: Pick<ContexteEquipe, 'team' | 'role'>, fichier: { name: string; type: string; bytes: ArrayBuffer }): Promise<Resultat<{ fichier: PriceAttachment }>> {
  if (contexte.role !== 'owner') return { ok: false, erreur: SEULEMENT_PROPRIETAIRE, statut: 403 };
  if (fichier.bytes.byteLength === 0) return { ok: false, erreur: 'Choisissez un fichier.', statut: 400 };
  if (fichier.bytes.byteLength > TAILLE_MAX) return { ok: false, erreur: 'Fichier trop lourd (7 Mo au plus).', statut: 400 };
  const mimeType = fichier.type || 'application/octet-stream';
  if (!FORMATS.test(mimeType)) return { ok: false, erreur: 'Formats acceptés : images (JPG, PNG, WebP…), PDF, Word, Excel ou texte.', statut: 400 };
  try {
    const teamId = contexte.team.id;
    const { accessToken } = await googleAccessForTeam(teamId, 'drive');
    const racine = await ensureDriveFolder(accessToken, 'Aumatly');
    const dossier = await ensureDriveFolder(accessToken, 'Prestations', racine.id);
    const nom = fichier.name.slice(0, 160) || 'Fichier';
    const cree = await uploadDriveFile(accessToken, { name: nom, mimeType, data: fichier.bytes, parentId: dossier.id });
    await indexCreatedFile(teamId, { id: cree.id, name: cree.name ?? nom, mimeType, parents: [dossier.id], modifiedTime: new Date().toISOString() }, dossier.id).catch(() => undefined);
    return { ok: true, fichier: { name: cree.name ?? nom, url: driveFileUrl(cree), driveFileId: cree.id, mimeType } };
  } catch (cause) {
    return { ok: false, erreur: echec(cause, 'Le fichier n’a pas pu être envoyé dans Google Drive. Réessayez dans un instant.'), statut: 400 };
  }
}

/**
 * Contrats : une ligne par client qui a un devis ou un contrat signé. Les montants viennent du devis (centimes) ou du
 * montant signé saisi (euros) ; aucun pourcentage d'acompte ni échéance n'est supposé.
 */
export async function listerContrats(contexte: Pick<ContexteEquipe, 'team'>) {
  const teamId = contexte.team.id;
  const [demandes, devis] = await Promise.all([
    db.select().from(leads).where(and(eq(leads.teamId, teamId), ne(leads.status, 'perdu'))).orderBy(desc(leads.updatedAt)),
    db.select().from(quotes).where(eq(quotes.teamId, teamId)).orderBy(desc(quotes.createdAt)),
  ]);
  const dernierDevis = new Map<number, Quote>();
  for (const ligne of devis) if (!dernierDevis.has(ligne.leadId)) dernierDevis.set(ligne.leadId, ligne);
  const lignes = demandes.flatMap((demande) => {
    const quote = dernierDevis.get(demande.id) ?? null;
    if (!quote && demande.status !== 'gagne') return [];
    const signe = demande.status === 'gagne' || quote?.status === 'SIGNÉ';
    const totalCentimes = signe && demande.signedAmount != null ? demande.signedAmount * 100 : quote?.totalCents ?? null;
    return [{
      demandeId: demande.id, client: demande.coupleName, mariage: demande.weddingDate, devisId: quote?.id ?? null,
      etat: signe ? ('signe' as const) : ('prepare' as const), totalCentimes, acompteRecu: demande.depositReceived,
    }];
  });
  const signes = lignes.filter((ligne) => ligne.etat === 'signe');
  return {
    lignes,
    resume: {
      signes: signes.length,
      montantSigneCentimes: signes.reduce((somme, ligne) => somme + (ligne.totalCentimes ?? 0), 0),
      acomptesRecus: signes.filter((ligne) => ligne.acompteRecu).length,
    },
    // Pour « Nouveau contrat » : les demandes qui ont au moins un devis, et leurs devis.
    devis: devis.map((ligne) => ({ id: ligne.id, demandeId: ligne.leadId, totalCentimes: ligne.totalCents, statut: ligne.status, creeLe: ligne.createdAt.toISOString() })),
    clients: demandes.filter((demande) => dernierDevis.has(demande.id)).map((demande) => ({ id: demande.id, nom: demande.coupleName })),
  };
}

export const signatureSchema = z.object({ demandeId: z.number().int().positive(), devisId: z.number().int().positive() });

/** Le client a signé ce devis : la demande passe « signée » (relances arrêtées) avec le montant du devis. */
export async function signerDevis(contexte: Pick<ContexteEquipe, 'team' | 'user'>, entree: z.infer<typeof signatureSchema>): Promise<Resultat<{ message: string }>> {
  const teamId = contexte.team.id;
  const [demande] = await db.select().from(leads).where(and(eq(leads.id, entree.demandeId), eq(leads.teamId, teamId))).limit(1);
  const [devis] = await db.select().from(quotes).where(and(eq(quotes.id, entree.devisId), eq(quotes.teamId, teamId), eq(quotes.leadId, entree.demandeId))).limit(1);
  if (!demande || !devis) return { ok: false, erreur: 'Ce devis n’appartient pas à cette demande.', statut: 404 };
  // Montant signé en euros (comme la saisie « Montant signé (€) »), le devis étant en centimes.
  await updateLeadStatus(contexte.team, demande, 'gagne', Math.round(devis.totalCents / 100), contexte.user.id);
  await db.update(quotes).set({ status: 'SIGNÉ' }).where(and(eq(quotes.id, devis.id), eq(quotes.teamId, teamId)));
  return { ok: true, message: 'Devis signé : la demande est passée « signée » et les relances sont arrêtées. Ses tâches peuvent être préparées dans Tâches.' };
}

export const acompteSchema = z.object({ recu: z.boolean() });

/** Acompte reçu ou non : saisi par le prestataire, jamais déduit. */
export async function marquerAcompte(contexte: Pick<ContexteEquipe, 'team'>, demandeId: number, recu: boolean): Promise<Resultat<{ message: string }>> {
  const [modifiee] = await db.update(leads).set({ depositReceived: recu })
    .where(and(eq(leads.id, demandeId), eq(leads.teamId, contexte.team.id))).returning({ id: leads.id });
  if (!modifiee) return { ok: false, erreur: 'Cette demande n’existe pas dans votre espace.', statut: 404 };
  return { ok: true, message: recu ? 'Acompte marqué reçu.' : 'Acompte remis en attente.' };
}
