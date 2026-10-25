import 'server-only';

// Signaux produit pour l'équipe d'agents (Paperclip) : ce qui se passe dans Aumatly, en chiffres.
// Uniquement des agrégats et les retours écrits par les prestataires : aucune donnée de couple, aucun
// contenu Gmail (règles « Limited Use » de Google), aucune adresse e-mail.

import { and, count, desc, eq, gte, inArray, isNotNull, sql } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { callEvents, destinations, deviceTokens, errorEvents, feedback, leadMessages, leads, quotes, teams } from '@/lib/db/schema';
import { aiProvider } from '@/lib/ai/provider';
import { googleServicesOf, isOAuthGoogle } from '@/lib/google/destination';

const DAY = 86_400_000;

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

export async function productSignals(now = new Date()) {
  const week = new Date(now.getTime() - 7 * DAY);
  const month = new Date(now.getTime() - 30 * DAY);
  const hour = new Date(now.getTime() - 3_600_000);
  const total = async (query: Promise<{ value: number }[]>) => (await query)[0]?.value ?? 0;

  const [
    espaces, nouveaux, actifs, recues, repondues, signees, parSource, delais,
    googleRows, brouillons, envoyes, devisGeneres, devisEnvoyes, appareils, appels, reconnus,
    retoursOuverts, derniersRetours, erreurs,
  ] = await Promise.all([
    total(db.select({ value: count() }).from(teams)),
    total(db.select({ value: count() }).from(teams).where(gte(teams.createdAt, week))),
    total(db.select({ value: sql<number>`count(distinct ${leads.teamId})`.mapWith(Number) }).from(leads).where(gte(leads.updatedAt, week))),
    total(db.select({ value: count() }).from(leads).where(gte(leads.createdAt, week))),
    total(db.select({ value: count() }).from(leads).where(gte(leads.firstResponseAt, week))),
    total(db.select({ value: count() }).from(leads).where(and(eq(leads.status, 'gagne'), gte(leads.updatedAt, week)))),
    db.select({ source: leads.source, value: count() }).from(leads).where(gte(leads.createdAt, week)).groupBy(leads.source),
    db.select({ createdAt: leads.createdAt, firstResponseAt: leads.firstResponseAt }).from(leads)
      .where(and(isNotNull(leads.firstResponseAt), gte(leads.createdAt, month))).limit(5000),
    db.select({ kind: destinations.kind, config: destinations.config, enabled: destinations.enabled }).from(destinations).where(eq(destinations.kind, 'google')),
    total(db.select({ value: count() }).from(leadMessages).where(and(eq(leadMessages.kind, 'draft'), eq(leadMessages.aiGenerated, true), gte(leadMessages.createdAt, week)))),
    total(db.select({ value: count() }).from(leadMessages).where(and(eq(leadMessages.kind, 'sent'), gte(leadMessages.createdAt, week)))),
    total(db.select({ value: count() }).from(quotes).where(gte(quotes.createdAt, week))),
    total(db.select({ value: count() }).from(quotes).where(and(eq(quotes.status, 'envoye'), gte(quotes.createdAt, week)))),
    total(db.select({ value: count() }).from(deviceTokens)),
    total(db.select({ value: count() }).from(callEvents).where(and(eq(callEvents.state, 'sonne'), gte(callEvents.createdAt, week)))),
    total(db.select({ value: count() }).from(callEvents).where(and(eq(callEvents.state, 'sonne'), isNotNull(callEvents.leadId), gte(callEvents.createdAt, week)))),
    total(db.select({ value: count() }).from(feedback).where(inArray(feedback.status, ['nouveau', 'pris_en_charge']))),
    db.select({ id: feedback.id, type: feedback.kind, message: feedback.message, page: feedback.page, statut: feedback.status, note: feedback.agentNote, creeLe: feedback.createdAt })
      .from(feedback).where(inArray(feedback.status, ['nouveau', 'pris_en_charge'])).orderBy(desc(feedback.createdAt)).limit(50),
    db.select({ route: errorEvents.route, type: errorEvents.kind, message: errorEvents.message, nombre: errorEvents.count, premiereFois: errorEvents.firstAt, derniereFois: errorEvents.lastAt })
      .from(errorEvents).where(gte(errorEvents.lastAt, week)).orderBy(desc(errorEvents.count)).limit(20),
  ]);

  const linked = googleRows.filter((row) => row.enabled && isOAuthGoogle(row.kind, row.config));
  const minutes = delais.map((row) => Math.max(0, Math.round((row.firstResponseAt!.getTime() - row.createdAt.getTime()) / 60_000)));

  return {
    genereLe: now.toISOString(),
    periode: { debut: week.toISOString(), fin: now.toISOString() },
    version: { commit: process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.COMMIT_SHA ?? null, environnement: process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? null },
    espaces: { total: espaces, actifs7j: actifs, nouveaux7j: nouveaux },
    demandes: {
      recues7j: recues, repondues7j: repondues, signees7j: signees,
      parSource7j: Object.fromEntries(parSource.map((row) => [row.source, row.value])),
      delaiMedianReponseMinutes30j: median(minutes),
    },
    google: {
      comptesRelies: linked.length,
      avecReception: linked.filter((row) => googleServicesOf(row.config).includes('gmail')).length,
      aReconnecter: linked.filter((row) => row.config.reconnect === 'true').length,
      relevesDerniereHeure: linked.filter((row) => Date.parse(row.config.gmailCheckedAt ?? '') >= hour.getTime()).length,
    },
    ia: { fournisseur: aiProvider(), brouillons7j: brouillons, envoyes7j: envoyes },
    devis: { generes7j: devisGeneres, envoyes7j: devisEnvoyes },
    telephone: { appareilsRelies: appareils, appels7j: appels, appelsReconnus7j: reconnus },
    retours: { ouverts: retoursOuverts, derniers: derniersRetours },
    erreurs,
  };
}

export type ProductSignals = Awaited<ReturnType<typeof productSignals>>;
