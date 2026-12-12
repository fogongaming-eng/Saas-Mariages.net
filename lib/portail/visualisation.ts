import 'server-only';

import { and, desc, eq, inArray, ne } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/lib/db/drizzle';
import { driveItems, leads, priceItems, quotes, reports, teams, type LeadStatus, type QuoteStatus } from '@/lib/db/schema';
import type { ContexteEquipe } from '@/lib/portail/acces';
import type { Resultat } from '@/lib/portail/fiche';
import { natureFichier, replier, type Nature } from '@/lib/portail/bibliotheque';
import { previewable } from '@/lib/drive/preview';

// Vue « œil » d'un élément de la bibliothèque (mission du 12 déc. 2026, phase 4). Tout vient des données d'Aumatly :
// montants enregistrés du devis (jamais recalculés), lignes, catégories du catalogue, champs de la demande. Les
// indicateurs dérivés (prix par invité, écart au budget, jours restants) sont de simples divisions ou différences, que
// l'interface présente comme calculées. Un fichier Drive montre ce que l'index en sait (résumé et étiquettes posés par
// l'IA lors de l'indexation, début du texte) : aucune donnée n'en est extraite ici. Lecture seule, filtrée par team_id.

/** Clé d'un élément : celle de la bibliothèque (`devis:12`) ou sa forme d'adresse (`devis-12`). */
export const cleSchema = z.string().regex(/^((devis|rapport)[:-]\d{1,9}|drive[:-][A-Za-z0-9_-]{10,200})$/);

const ETATS: Record<QuoteStatus, string> = { BROUILLON: 'Brouillon', 'ENVOYÉ': 'Envoyé', VU: 'Vu par le client', 'SIGNÉ': 'Signé' };
const JOUR = 86_400_000;
const introuvable = { ok: false as const, erreur: 'Élément introuvable.', statut: 404 };

/** Jours entiers entre aujourd'hui et une date `AAAA-MM-JJ` (négatif quand elle est passée). */
const joursJusqua = (jour: string, maintenant = new Date()) => {
  const aujourdhui = Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth(), maintenant.getUTCDate());
  return Math.round((Date.parse(`${jour}T00:00:00Z`) - aujourdhui) / JOUR);
};
const compact = (texte: string) => replier(texte).replace(/[^a-z0-9]/g, '');

export type VueDevis = {
  sorte: 'devis';
  nature: 'devis' | 'contrat';
  numero: number;
  statut: QuoteStatus;
  etat: string;
  creeLe: string;
  valableJusquau: string;
  montants: { sousTotalCentimes: number; remisePourcent: number; remiseCentimes: number; horsTaxeCentimes: number; tvaCentimes: number; totalCentimes: number };
  prestataire: string;
  client: {
    demandeId: number; nom: string; mariage: string | null; lieu: string | null; invites: number | null; budgetCentimes: number | null;
    statut: LeadStatus; acompteRecu: boolean; montantSigneCentimes: number | null;
  };
  lignes: { nom: string; categorie: string | null; quantite: number; unite: string; prixUnitaireCentimes: number; tva: number; totalHtCentimes: number }[];
  parCategorie: { categorie: string; totalHtCentimes: number; part: number }[];
  indicateurs: {
    nombrePrestations: number;
    prixParInviteCentimes: number | null;
    ecartBudgetCentimes: number | null;
    joursValidite: number | null;
    joursAvantMariage: number | null;
  };
  autresDevis: { numero: number; etat: string; totalCentimes: number; creeLe: string; ecartCentimes: number }[];
  lienPdf: string;
};
export type VueFichier = {
  sorte: 'fichier';
  nature: Nature;
  titre: string;
  sorteFichier: string;
  mimeType: string | null;
  tailleOctets: number | null;
  proprietaire: string | null;
  modifieLe: string | null;
  resume: string | null;
  etiquettes: string[];
  debutTexte: string | null;
  client: { demandeId: number; nom: string } | null;
  lienPage: string;
  lienGoogle: string | null;
  /** Aperçu PDF servi par Aumatly (le PDF, ou l'export d'un fichier Google) ; image : sa miniature en grand. */
  apercuPdf: string | null;
  miniature: string | null;
};
export type VueRapport = {
  sorte: 'rapport';
  titre: string;
  debut: string;
  fin: string;
  creeLe: string;
  narration: string | null;
  diagnostic: { works: string[]; fails: string[]; actions: string[] };
  indicateurs: { cle: string; valeur: number }[];
  criteres: { libelle: string; unite: string; sens: 'max' | 'min'; objectif: number; reel: number | null; etat: 'ok' | 'ko' | 'inconnu' }[];
  parSource: { source: string; recues: number; signees: number }[];
  objectifs: { cle: string; valeur: number }[];
};
export type Vue = VueDevis | VueFichier | VueRapport;

// Critères et sources d'un rapport (lib/ai/report.ts), relus du JSON enregistré : une entrée mal formée est écartée.
const critereSchema = z.object({
  label: z.string(), unit: z.string().catch(''), direction: z.enum(['max', 'min']), target: z.number(),
  actual: z.number().nullable().catch(null), status: z.enum(['ok', 'ko', 'inconnu']).catch('inconnu'),
});
const sourceSchema = z.object({ source: z.string(), received: z.number(), won: z.number() });
const entrees = <T>(schema: z.ZodType<T>, valeur: unknown): T[] =>
  (Array.isArray(valeur) ? valeur : []).flatMap((entree) => {
    const lu = schema.safeParse(entree);
    return lu.success ? [lu.data] : [];
  });

/** Paires nom → nombre d'un objet JSON (un niveau), dans l'ordre des noms. */
const nombres = (objet: Record<string, unknown> | null | undefined) =>
  Object.entries(objet ?? {})
    .filter((entree): entree is [string, number] => typeof entree[1] === 'number' && Number.isFinite(entree[1]))
    .map(([cle, valeur]) => ({ cle, valeur }))
    .sort((a, b) => a.cle.localeCompare(b.cle));

export async function visualiser(contexte: Pick<ContexteEquipe, 'team'>, cle: string): Promise<Resultat<{ vue: Vue }>> {
  if (!cleSchema.safeParse(cle).success) return { ok: false, erreur: 'Élément inconnu.', statut: 400 };
  const teamId = contexte.team.id;
  const separation = cle.search(/[:-]/);
  const sorte = cle.slice(0, separation);
  const id = cle.slice(separation + 1);

  if (sorte === 'devis') {
    const [devis] = await db.select().from(quotes).where(and(eq(quotes.id, Number(id)), eq(quotes.teamId, teamId))).limit(1);
    if (!devis) return introuvable;
    const [[demande], [equipe], autres] = await Promise.all([
      db.select().from(leads).where(and(eq(leads.id, devis.leadId), eq(leads.teamId, teamId))).limit(1),
      db.select({ nom: teams.name }).from(teams).where(eq(teams.id, teamId)).limit(1),
      db.select({ id: quotes.id, statut: quotes.status, total: quotes.totalCents, creeLe: quotes.createdAt }).from(quotes)
        .where(and(eq(quotes.teamId, teamId), eq(quotes.leadId, devis.leadId), ne(quotes.id, devis.id)))
        .orderBy(desc(quotes.createdAt), desc(quotes.id)).limit(10),
    ]);
    if (!demande) return introuvable;
    const ids = [...new Set(devis.lines.map((ligne) => ligne.priceItemId).filter((n) => n > 0))];
    const catalogue = ids.length
      ? await db.select({ id: priceItems.id, categorie: priceItems.category }).from(priceItems).where(and(eq(priceItems.teamId, teamId), inArray(priceItems.id, ids)))
      : [];
    const categorieDe = new Map(catalogue.map((item) => [item.id, item.categorie?.trim() || null]));
    const lignes = devis.lines.map((ligne) => ({
      nom: ligne.name,
      categorie: categorieDe.get(ligne.priceItemId) ?? null,
      quantite: ligne.quantity,
      unite: ligne.unit,
      prixUnitaireCentimes: ligne.unitPriceCents,
      tva: ligne.vatRate,
      totalHtCentimes: ligne.quantity * ligne.unitPriceCents,
    }));
    const sommes = new Map<string, number>();
    for (const ligne of lignes) sommes.set(ligne.categorie ?? 'Sans catégorie', (sommes.get(ligne.categorie ?? 'Sans catégorie') ?? 0) + ligne.totalHtCentimes);
    const totalLignes = lignes.reduce((somme, ligne) => somme + ligne.totalHtCentimes, 0);
    // Le dernier devis d'une demande signée est son contrat, comme dans la bibliothèque et l'onglet Contrats.
    const dernier = autres.every((autre) => autre.creeLe < devis.createdAt || (autre.creeLe.getTime() === devis.createdAt.getTime() && autre.id < devis.id));
    const signe = devis.status === 'SIGNÉ' || (demande.status === 'gagne' && dernier);
    const vue: VueDevis = {
      sorte: 'devis',
      nature: signe ? 'contrat' : 'devis',
      numero: devis.id,
      statut: devis.status,
      etat: signe ? (demande.depositReceived ? 'Acompte reçu' : 'Acompte en attente') : demande.status === 'perdu' ? 'Demande perdue' : ETATS[devis.status],
      creeLe: devis.createdAt.toISOString(),
      valableJusquau: devis.validUntil,
      montants: {
        sousTotalCentimes: devis.subtotalCents,
        remisePourcent: devis.discountPercent,
        remiseCentimes: devis.discountCents,
        horsTaxeCentimes: devis.subtotalCents - devis.discountCents,
        tvaCentimes: devis.taxCents,
        totalCentimes: devis.totalCents,
      },
      prestataire: equipe?.nom ?? '',
      client: {
        demandeId: demande.id,
        nom: demande.coupleName,
        mariage: demande.weddingDate,
        lieu: demande.location,
        invites: demande.guests,
        budgetCentimes: demande.budget != null ? demande.budget * 100 : null,
        statut: demande.status,
        acompteRecu: demande.depositReceived,
        montantSigneCentimes: demande.signedAmount != null ? demande.signedAmount * 100 : null,
      },
      lignes,
      parCategorie: [...sommes]
        .map(([categorie, totalHtCentimes]) => ({ categorie, totalHtCentimes, part: totalLignes ? Math.round((totalHtCentimes / totalLignes) * 100) : 0 }))
        .sort((a, b) => b.totalHtCentimes - a.totalHtCentimes),
      indicateurs: {
        nombrePrestations: lignes.length,
        prixParInviteCentimes: demande.guests && demande.guests > 0 ? Math.round(devis.totalCents / demande.guests) : null,
        ecartBudgetCentimes: demande.budget != null && demande.budget > 0 ? devis.totalCents - demande.budget * 100 : null,
        joursValidite: signe ? null : joursJusqua(devis.validUntil),
        joursAvantMariage: demande.weddingDate ? joursJusqua(demande.weddingDate) : null,
      },
      autresDevis: autres.map((autre) => ({
        numero: autre.id, etat: ETATS[autre.statut], totalCentimes: autre.total, creeLe: autre.creeLe.toISOString(), ecartCentimes: autre.total - devis.totalCents,
      })),
      lienPdf: `/api/quotes/${devis.id}/pdf`,
    };
    return { ok: true, vue };
  }

  if (sorte === 'rapport') {
    const [rapport] = await db.select().from(reports).where(and(eq(reports.id, Number(id)), eq(reports.teamId, teamId))).limit(1);
    if (!rapport) return introuvable;
    const date = (jour: string) => new Date(`${jour}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
    return {
      ok: true,
      vue: {
        sorte: 'rapport',
        titre: `Rapport du ${date(rapport.periodStart)} au ${date(rapport.periodEnd)}`,
        debut: rapport.periodStart,
        fin: rapport.periodEnd,
        creeLe: rapport.createdAt.toISOString(),
        narration: rapport.narrative,
        diagnostic: { works: rapport.diagnosis?.works ?? [], fails: rapport.diagnosis?.fails ?? [], actions: rapport.diagnosis?.actions ?? [] },
        indicateurs: nombres(rapport.metrics),
        criteres: entrees(critereSchema, rapport.criteria).map((c) => ({
          libelle: c.label, unite: c.unit, sens: c.direction, objectif: c.target, reel: c.actual, etat: c.status,
        })),
        parSource: entrees(sourceSchema, rapport.metrics?.bySource).map((s) => ({ source: s.source, recues: s.received, signees: s.won })),
        objectifs: nombres(rapport.suggestedTargets),
      },
    };
  }

  const [fichier] = await db.select().from(driveItems)
    .where(and(eq(driveItems.teamId, teamId), eq(driveItems.googleId, id), eq(driveItems.trashed, false))).limit(1);
  const nature = fichier ? natureFichier({ kind: fichier.kind, name: fichier.name, aiTags: fichier.aiTags ?? [] }) : null;
  if (!fichier || !nature) return introuvable;
  const nom = compact(fichier.name);
  const couple = (await db.select({ id: leads.id, nom: leads.coupleName }).from(leads).where(eq(leads.teamId, teamId)))
    .map((demande) => ({ ...demande, cle: compact(demande.nom) }))
    .filter((demande) => demande.cle.length >= 6 && nom.includes(demande.cle))
    .sort((a, b) => b.cle.length - a.cle.length)[0];
  const lien = encodeURIComponent(fichier.googleId);
  return {
    ok: true,
    vue: {
      sorte: 'fichier',
      nature,
      titre: fichier.name,
      sorteFichier: fichier.kind,
      mimeType: fichier.mimeType,
      tailleOctets: fichier.size ?? null,
      proprietaire: fichier.ownerName,
      modifieLe: fichier.modifiedAt ? fichier.modifiedAt.toISOString() : null,
      resume: fichier.aiSummary,
      etiquettes: fichier.aiTags ?? [],
      debutTexte: fichier.contentText ? fichier.contentText.slice(0, 800) : null,
      client: couple ? { demandeId: couple.id, nom: couple.nom } : null,
      lienPage: fichier.kind === 'doc' ? `/documents/${lien}` : fichier.kind === 'sheet' ? `/tableur/${lien}` : `/fichiers?fichier=${lien}`,
      lienGoogle: fichier.webViewLink,
      apercuPdf: previewable(fichier.mimeType) ? `/api/drive/apercu/${lien}` : null,
      miniature: nature === 'media' && fichier.mimeType?.startsWith('image/') ? `/api/drive/miniature/${lien}?taille=grande` : null,
    },
  };
}
