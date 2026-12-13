import 'server-only';

import { and, desc, eq, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/lib/db/drizzle';
import { driveItems, driveSyncState, leads, managedSpreadsheets, quotes, reports, type QuoteStatus } from '@/lib/db/schema';
import type { ContexteEquipe } from '@/lib/portail/acces';

// Bibliothèque de la nouvelle interface (mission du 12 déc. 2026, phase 3) : tous les documents de l'espace en un seul
// endroit — devis et contrats d'Aumatly, rapports, fichiers de l'index Google Drive (documents, tableaux, PDF, images ;
// factures, contrats et devis reconnus à leur nom ou à leurs étiquettes) — classés par nature, origine, client et date,
// avec recherche, filtres et vue d'ensemble. Lecture seule : chaque élément s'ouvre dans sa page. Le déterministe avant
// l'IA : la nature vient du nom, des étiquettes déjà posées et de la sorte du fichier, jamais d'un appel à un modèle.

export const NATURES = ['devis', 'contrat', 'facture', 'document', 'tableau', 'rapport', 'media', 'autre'] as const;
export const ORIGINES = ['aumatly', 'drive'] as const;
export const PERIODES = ['7j', '30j', '12m', 'tout'] as const;
export type Nature = (typeof NATURES)[number];
export type Origine = (typeof ORIGINES)[number];

export const bibliothequeSchema = z.object({
  q: z.string().trim().max(100).catch(''),
  nature: z.enum(NATURES).nullable().catch(null),
  origine: z.enum(ORIGINES).nullable().catch(null),
  client: z.coerce.number().int().positive().nullable().catch(null),
  periode: z.enum(PERIODES).catch('tout'),
  /** « 1 » : seulement ce qui attend quelque chose (devis envoyé sans réponse, acompte d'un contrat). */
  attente: z.enum(['0', '1']).catch('0').transform((valeur) => valeur === '1'),
});
export type FiltreBibliotheque = z.infer<typeof bibliothequeSchema>;

export type ElementBibliotheque = {
  /** `devis:<id>`, `rapport:<id>` ou `drive:<id Google>`. */
  cle: string;
  nature: Nature;
  origine: Origine;
  titre: string;
  client: string | null;
  demandeId: number | null;
  /** Création (Aumatly) ou dernière modification (Drive), ISO. */
  date: string;
  montantCentimes: number | null;
  etat: string | null;
  enAttente: boolean;
  /** Page de la nouvelle interface (ou de l'ancienne, tant qu'elle n'est pas migrée). */
  lien: string;
  lienExterne: string | null;
  extrait: string | null;
  etiquettes: string[];
};

/** Plus de fichiers que cela : les plus récents seulement, la réponse le dit (`tronque`). */
const LIMITE_DRIVE = 3000;
const LIMITE_ELEMENTS = 300;
const JOUR = 86_400_000;

/** Texte sans accents ni majuscules, pour chercher et comparer. */
export const replier = (texte: string) => texte.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('fr-FR');
/** Lettres et chiffres seulement : « Léa & Thomas » et « lea_thomas » se rejoignent. */
export const compact = (texte: string) => replier(texte).replace(/[^a-z0-9]/g, '');

/**
 * Client d'un fichier ou d'un dossier : un nom de couple (6 lettres et chiffres au moins) écrit dans son nom ; le plus
 * long l'emporte (« Léa & Thomas Martin » avant « Léa & Thomas »). Bibliothèque, vue « œil » et relations.
 */
export function reconnaisseurDeCouple<T extends { nom: string }>(demandes: T[]): (nom: string) => T | null {
  const couples = demandes
    .map((demande) => ({ demande, cle: compact(demande.nom) }))
    .filter((couple) => couple.cle.length >= 6)
    .sort((a, b) => b.cle.length - a.cle.length);
  return (nom: string) => {
    const texte = compact(nom);
    return couples.find((couple) => texte.includes(couple.cle))?.demande ?? null;
  };
}

// Mots entiers (séparés par autre chose qu'une lettre) : « devise » n'est pas un devis, « refacturation » pas une facture.
const MOTS: [Nature, RegExp][] = [
  ['facture', /(^|[^a-z])(factures?|invoices?)(?![a-z])/],
  ['contrat', /(^|[^a-z])(contrats?|contracts?)(?![a-z])/],
  ['devis', /(^|[^a-z])(devis|quotes?|estimates?)(?![a-z])/],
];

/** Nature d'un fichier de l'index Drive : son nom ou ses étiquettes (facture, contrat, devis), sinon sa sorte. */
export function natureFichier(fichier: { kind: string; name: string; aiTags: string[] }): Nature | null {
  if (fichier.kind === 'folder') return null;
  const texte = replier(`${fichier.name} ${fichier.aiTags.join(' ')}`);
  for (const [nature, motif] of MOTS) if (motif.test(texte)) return nature;
  if (fichier.kind === 'sheet') return 'tableau';
  if (fichier.kind === 'image' || fichier.kind === 'video') return 'media';
  if (fichier.kind === 'doc' || fichier.kind === 'pdf' || fichier.kind === 'slides') return 'document';
  return 'autre';
}

const ETATS_DEVIS: Record<QuoteStatus, string> = { BROUILLON: 'Brouillon', 'ENVOYÉ': 'Envoyé', VU: 'Vu par le client', 'SIGNÉ': 'Signé' };

const dateLongue = (jour: string) =>
  new Date(`${jour}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

// Recherche dans le texte des fichiers sans l'extension unaccent : mêmes accents retirés des deux côtés. Les capitales
// accentuées sont traduites avant lower(), qui ne les connaît pas sous une base en locale C (PGlite).
const AVEC_ACCENTS = 'àâäáãåçéèêëíìîïñóòôöõúùûüýÿÀÂÄÁÃÅÇÉÈÊËÍÌÎÏÑÓÒÔÖÕÚÙÛÜÝ';
const SANS_ACCENTS = 'aaaaaaceeeeiiiinooooouuuuyyaaaaaaceeeeiiiinooooouuuuy';
const plie = (colonne: unknown) => sql`lower(translate(coalesce(${colonne}, ''), ${AVEC_ACCENTS}, ${SANS_ACCENTS}))`;

/** Fichiers de l'espace dont le nom, le résumé ou le texte contient la recherche (sans accents ni majuscules). */
async function fichiersQuiContiennent(teamId: number, recherche: string): Promise<Set<string>> {
  const motif = `%${replier(recherche).replace(/[\\%_]/g, (caractere) => `\\${caractere}`)}%`;
  const lignes = await db.select({ googleId: driveItems.googleId }).from(driveItems)
    .where(and(
      eq(driveItems.teamId, teamId), eq(driveItems.trashed, false), ne(driveItems.kind, 'folder'),
      sql`(${plie(driveItems.name)} like ${motif} or ${plie(driveItems.aiSummary)} like ${motif} or ${plie(driveItems.contentText)} like ${motif})`,
    ))
    .limit(LIMITE_DRIVE);
  return new Set(lignes.map((ligne) => ligne.googleId));
}

/** Les douze derniers mois, du plus ancien au mois en cours (`AAAA-MM`, en temps universel). */
function douzeMois(maintenant: Date): string[] {
  return Array.from({ length: 12 }, (_, i) => {
    const jour = new Date(Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth() - 11 + i, 1));
    return jour.toISOString().slice(0, 7);
  });
}

export async function listerBibliotheque(contexte: Pick<ContexteEquipe, 'team'>, filtre: FiltreBibliotheque) {
  const teamId = contexte.team.id;
  const [demandes, devis, rapports, fichiers, tableauxTenus, synchro] = await Promise.all([
    db.select({ id: leads.id, nom: leads.coupleName, statut: leads.status, acompte: leads.depositReceived }).from(leads).where(eq(leads.teamId, teamId)),
    db.select({ id: quotes.id, leadId: quotes.leadId, statut: quotes.status, total: quotes.totalCents, creeLe: quotes.createdAt })
      .from(quotes).where(eq(quotes.teamId, teamId)).orderBy(desc(quotes.createdAt), desc(quotes.id)),
    db.select({ id: reports.id, debut: reports.periodStart, fin: reports.periodEnd, creeLe: reports.createdAt, narration: reports.narrative })
      .from(reports).where(eq(reports.teamId, teamId)).orderBy(desc(reports.createdAt)).limit(200),
    db.select({
      googleId: driveItems.googleId, name: driveItems.name, kind: driveItems.kind, webViewLink: driveItems.webViewLink,
      aiSummary: driveItems.aiSummary, aiTags: driveItems.aiTags, modifiedAt: driveItems.modifiedAt, syncedAt: driveItems.syncedAt,
    }).from(driveItems)
      .where(and(eq(driveItems.teamId, teamId), eq(driveItems.trashed, false), ne(driveItems.kind, 'folder')))
      .orderBy(desc(sql`coalesce(${driveItems.modifiedAt}, ${driveItems.syncedAt})`))
      .limit(LIMITE_DRIVE + 1),
    db.select({ spreadsheetId: managedSpreadsheets.spreadsheetId }).from(managedSpreadsheets)
      .where(and(eq(managedSpreadsheets.teamId, teamId), eq(managedSpreadsheets.status, 'actif'))),
    db.select({ dernier: driveSyncState.lastSyncAt }).from(driveSyncState).where(eq(driveSyncState.teamId, teamId)).limit(1),
  ]);

  const demandeDe = new Map(demandes.map((demande) => [demande.id, demande]));
  // Client d'un fichier : un nom de couple écrit dans le nom du fichier.
  const coupleDuNom = reconnaisseurDeCouple(demandes);

  // Un devis signé, ou le dernier devis d'une demande signée, est un contrat (comme l'onglet Contrats).
  const dernierDevis = new Set<number>();
  const vu = new Set<number>();
  for (const ligne of devis) if (!vu.has(ligne.leadId)) { vu.add(ligne.leadId); dernierDevis.add(ligne.id); }

  const elements: ElementBibliotheque[] = [];
  for (const ligne of devis) {
    const demande = demandeDe.get(ligne.leadId);
    const signe = ligne.statut === 'SIGNÉ' || (demande?.statut === 'gagne' && dernierDevis.has(ligne.id));
    const ouverte = demande?.statut !== 'perdu';
    elements.push({
      cle: `devis:${ligne.id}`,
      nature: signe ? 'contrat' : 'devis',
      origine: 'aumatly',
      titre: `${signe ? 'Contrat' : 'Devis'} n° ${ligne.id}`,
      client: demande?.nom ?? null,
      demandeId: ligne.leadId,
      date: ligne.creeLe.toISOString(),
      montantCentimes: ligne.total,
      etat: signe ? (demande?.acompte ? 'Acompte reçu' : 'Acompte en attente') : ouverte ? ETATS_DEVIS[ligne.statut] : 'Demande perdue',
      enAttente: signe ? !demande?.acompte : ouverte && (ligne.statut === 'ENVOYÉ' || ligne.statut === 'VU'),
      lien: `/demandes/${ligne.leadId}`,
      lienExterne: null,
      extrait: null,
      etiquettes: [],
    });
  }
  for (const rapport of rapports) {
    elements.push({
      cle: `rapport:${rapport.id}`,
      nature: 'rapport',
      origine: 'aumatly',
      titre: `Rapport du ${dateLongue(rapport.debut)} au ${dateLongue(rapport.fin)}`,
      client: null,
      demandeId: null,
      date: rapport.creeLe.toISOString(),
      montantCentimes: null,
      etat: null,
      enAttente: false,
      lien: '/dashboard/rapports',
      lienExterne: null,
      extrait: rapport.narration ? rapport.narration.slice(0, 200) : null,
      etiquettes: [],
    });
  }
  const tenus = new Set(tableauxTenus.map((tableau) => tableau.spreadsheetId).filter(Boolean));
  for (const fichier of fichiers.slice(0, LIMITE_DRIVE)) {
    const etiquettes = fichier.aiTags ?? [];
    const nature = natureFichier({ kind: fichier.kind, name: fichier.name, aiTags: etiquettes });
    if (!nature) continue;
    const couple = coupleDuNom(fichier.name);
    const id = encodeURIComponent(fichier.googleId);
    elements.push({
      cle: `drive:${fichier.googleId}`,
      nature,
      origine: tenus.has(fichier.googleId) ? 'aumatly' : 'drive',
      titre: fichier.name,
      client: couple?.nom ?? null,
      demandeId: couple?.id ?? null,
      date: (fichier.modifiedAt ?? fichier.syncedAt).toISOString(),
      montantCentimes: null,
      etat: null,
      enAttente: false,
      lien: fichier.kind === 'doc' ? `/documents/${id}` : fichier.kind === 'sheet' ? `/tableur/${id}` : `/fichiers?fichier=${id}`,
      lienExterne: fichier.webViewLink,
      extrait: fichier.aiSummary ? fichier.aiSummary.slice(0, 200) : null,
      etiquettes: etiquettes.slice(0, 5),
    });
  }
  elements.sort((a, b) => b.date.localeCompare(a.date));

  // Vue d'ensemble : toute la bibliothèque, quels que soient les filtres.
  const maintenant = new Date();
  const parNature = Object.fromEntries(NATURES.map((nature) => [nature, 0])) as Record<Nature, number>;
  for (const element of elements) parNature[element.nature] += 1;
  const mois = douzeMois(maintenant);
  const parMois = new Map(mois.map((m) => [m, 0]));
  for (const element of elements) {
    const m = element.date.slice(0, 7);
    if (parMois.has(m)) parMois.set(m, (parMois.get(m) ?? 0) + 1);
  }
  const vueEnsemble = {
    total: elements.length,
    parNature,
    enAttente: elements.filter((element) => element.enAttente).length,
    recents: elements.filter((element) => maintenant.getTime() - Date.parse(element.date) <= 7 * JOUR).length,
    parMois: mois.map((m) => ({ mois: m, nombre: parMois.get(m) ?? 0 })),
  };

  // Filtres.
  const recherche = replier(filtre.q);
  const dansLeTexte = filtre.q.length >= 2 ? await fichiersQuiContiennent(teamId, filtre.q) : null;
  const depuis = { '7j': 7, '30j': 30, '12m': 365, tout: null }[filtre.periode];
  const filtres = elements.filter((element) =>
    (!filtre.nature || element.nature === filtre.nature)
    && (!filtre.origine || element.origine === filtre.origine)
    && (!filtre.client || element.demandeId === filtre.client)
    && (!depuis || maintenant.getTime() - Date.parse(element.date) <= depuis * JOUR)
    && (!filtre.attente || element.enAttente)
    && (!recherche
      || replier(`${element.titre} ${element.client ?? ''} ${element.extrait ?? ''} ${element.etiquettes.join(' ')}`).includes(recherche)
      || (element.cle.startsWith('drive:') && (dansLeTexte?.has(element.cle.slice('drive:'.length)) ?? false))));

  const clients = new Map<number, string>();
  for (const element of elements) if (element.demandeId && element.client) clients.set(element.demandeId, element.client);

  return {
    filtre,
    driveIndexe: Boolean(synchro[0]?.dernier),
    tronque: fichiers.length > LIMITE_DRIVE,
    vueEnsemble,
    clients: [...clients].map(([id, nom]) => ({ id, nom })).sort((a, b) => a.nom.localeCompare(b.nom, 'fr')),
    total: filtres.length,
    elements: filtres.slice(0, LIMITE_ELEMENTS),
  };
}

export type Bibliotheque = Awaited<ReturnType<typeof listerBibliotheque>>;
