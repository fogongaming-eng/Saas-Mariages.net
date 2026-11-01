/**
 * Espace fondateur (repris de l'esprit du tableau de bord admin d'Open SaaS, MIT) : vue d'ensemble de la plateforme.
 * C'est la seule partie du code qui lit plusieurs équipes à la fois ; elle est réservée aux adresses de ADMIN_EMAILS,
 * ou à l'équipe d'agents du fondateur avec son jeton (AGENTS_API_TOKEN), qui n'en reçoit que des agrégats.
 * Elle n'écrit jamais dans les données d'un prestataire (seulement « message lu » et la suite donnée à un retour).
 */
import { and, count, desc, eq, gte, inArray, isNotNull, isNull, max, sql, sum } from 'drizzle-orm';
import { z } from 'zod';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import {
  agentRuns, callEvents, constitutionViolations, contactMessages, destinations, deviceTokens, errorEvents, escalations, feedback,
  leadMessages, leads, mailboxSyncs, mariagesSends, quotes, teamMembers, teams, users, type FeedbackStatus,
} from '@/lib/db/schema';
import { PAID_STATUSES } from '@/lib/payments/billing';
import { localAiProvider } from '@/lib/ai/provider';
import { anthropicPaidEnabled } from '@/lib/ai/anthropic-policy';
import { scrubPersonalData } from '@/lib/error-log';

type Db = PgDatabase<any, any>;
type Env = Record<string, string | undefined>;

/** Adresses autorisées, séparées par des virgules. Vide = personne (pas d'admin par défaut). */
export function adminEmails(env: Env = process.env): string[] {
  return (env.ADMIN_EMAILS ?? '').split(',').map((email) => email.trim().toLowerCase()).filter(Boolean);
}

export function isAdminEmail(email: string | null | undefined, env: Env = process.env): boolean {
  return Boolean(email) && adminEmails(env).includes(email!.trim().toLowerCase());
}

const DAY = 24 * 60 * 60 * 1000;

export async function platformStats(db: Db, now = new Date()) {
  const week = new Date(now.getTime() - 7 * DAY);
  const month = new Date(now.getTime() - 30 * DAY);
  const one = async (query: Promise<{ value: unknown }[]>) => Number((await query)[0]?.value ?? 0);
  const [teamsTotal, teamsNew, paying, leadsWeek, leadsMonth, runsMonth, costMonth, failedMonth, openEscalations, violationsWeek, unread] =
    await Promise.all([
      one(db.select({ value: count() }).from(teams)),
      one(db.select({ value: count() }).from(teams).where(gte(teams.createdAt, week))),
      one(db.select({ value: count() }).from(teams).where(inArray(teams.subscriptionStatus, [...PAID_STATUSES]))),
      one(db.select({ value: count() }).from(leads).where(gte(leads.createdAt, week))),
      one(db.select({ value: count() }).from(leads).where(gte(leads.createdAt, month))),
      one(db.select({ value: count() }).from(agentRuns).where(gte(agentRuns.startedAt, month))),
      one(db.select({ value: sum(agentRuns.costCents) }).from(agentRuns).where(gte(agentRuns.startedAt, month))),
      one(db.select({ value: count() }).from(agentRuns).where(and(gte(agentRuns.startedAt, month), eq(agentRuns.status, 'failed')))),
      one(db.select({ value: count() }).from(escalations).where(eq(escalations.status, 'open'))),
      one(db.select({ value: count() }).from(constitutionViolations).where(gte(constitutionViolations.createdAt, week))),
      one(db.select({ value: count() }).from(contactMessages).where(isNull(contactMessages.readAt))),
    ]);
  return { teamsTotal, teamsNew, paying, leadsWeek, leadsMonth, runsMonth, costMonth, failedMonth, openEscalations, violationsWeek, unread };
}

export type PlatformStats = Awaited<ReturnType<typeof platformStats>>;

/** Inscriptions par jour sur les `days` derniers jours (jours sans inscription compris). */
export async function signupsPerDay(db: Db, days = 14, now = new Date()) {
  const since = new Date(now.getTime() - (days - 1) * DAY);
  since.setUTCHours(0, 0, 0, 0);
  const rows: { day: string; value: number }[] = await db
    .select({ day: sql<string>`to_char(${teams.createdAt}, 'YYYY-MM-DD')`, value: count() })
    .from(teams).where(gte(teams.createdAt, since)).groupBy(sql`1`);
  const byDay = new Map(rows.map((row) => [row.day, Number(row.value)]));
  return Array.from({ length: days }, (_, i) => {
    const day = new Date(since.getTime() + i * DAY).toISOString().slice(0, 10);
    return { day, value: byDay.get(day) ?? 0 };
  });
}

/** Prestataires, du plus récent au plus ancien, avec leur propriétaire et leur activité. */
export async function listTeams(db: Db, limit = 200) {
  const rows = await db.select({
    id: teams.id, name: teams.name, createdAt: teams.createdAt, planName: teams.planName, status: teams.subscriptionStatus,
  }).from(teams).orderBy(desc(teams.createdAt)).limit(limit);
  if (rows.length === 0) return [];
  const ids = rows.map((row: { id: number }) => row.id);
  const [owners, activity] = await Promise.all([
    db.select({ teamId: teamMembers.teamId, email: users.email, name: users.name })
      .from(teamMembers).innerJoin(users, eq(teamMembers.userId, users.id))
      .where(and(inArray(teamMembers.teamId, ids), eq(teamMembers.role, 'owner'))),
    db.select({ teamId: leads.teamId, total: count(), last: max(leads.createdAt) })
      .from(leads).where(inArray(leads.teamId, ids)).groupBy(leads.teamId),
  ]);
  const ownerOf = new Map(owners.map((o: { teamId: number }) => [o.teamId, o]));
  const activityOf = new Map(activity.map((a: { teamId: number }) => [a.teamId, a]));
  return rows.map((row: { id: number; name: string; createdAt: Date; planName: string | null; status: string | null }) => {
    const owner = ownerOf.get(row.id) as { email: string; name: string | null } | undefined;
    const act = activityOf.get(row.id) as { total: number; last: Date | null } | undefined;
    return { ...row, ownerEmail: owner?.email ?? null, ownerName: owner?.name ?? null, leads: Number(act?.total ?? 0), lastLead: act?.last ?? null };
  });
}

export type AdminTeam = Awaited<ReturnType<typeof listTeams>>[number];

// ── Formulaire de contact du site ─────────────────────────────────────────────────────────

export const ContactSchema = z.object({
  name: z.string().trim().min(2, 'Indiquez votre nom.').max(100),
  email: z.string().trim().toLowerCase().email('Adresse e-mail invalide.').max(255),
  message: z.string().trim().min(10, 'Votre message est un peu court.').max(4000, 'Message trop long (4000 caractères au plus).'),
});

/** Au plus 3 messages par adresse et par heure : de quoi écrire, pas de quoi inonder. */
export const CONTACT_LIMIT_PER_HOUR = 3;

export async function saveContactMessage(db: Db, input: unknown, now = new Date()) {
  const parsed = ContactSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]?.message ?? 'Formulaire incomplet.' };
  const [recent] = await db.select({ value: count() }).from(contactMessages)
    .where(and(eq(contactMessages.email, parsed.data.email), gte(contactMessages.createdAt, new Date(now.getTime() - 60 * 60 * 1000))));
  if (Number(recent?.value ?? 0) >= CONTACT_LIMIT_PER_HOUR) {
    return { ok: false as const, error: 'Nous avons bien reçu vos messages. Nous vous répondons très vite.' };
  }
  await db.insert(contactMessages).values(parsed.data);
  return { ok: true as const, message: parsed.data };
}

export async function listContactMessages(db: Db, limit = 100) {
  return db.select().from(contactMessages).orderBy(desc(contactMessages.createdAt)).limit(limit);
}

export async function markContactRead(db: Db, id: number, now = new Date()) {
  await db.update(contactMessages).set({ readAt: now }).where(and(eq(contactMessages.id, id), isNull(contactMessages.readAt)));
}

// ── Signaux produit pour l'équipe d'agents (Paperclip) ─────────────────────────────────────

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : Math.round((sorted[middle - 1]! + sorted[middle]!) / 2);
}

const byKey = (rows: { key: string | null; value: unknown }[]) =>
  Object.fromEntries(rows.map((row) => [row.key ?? 'inconnu', Number(row.value)]));

/**
 * Ce qui se passe dans Aumatly, en chiffres : de quoi décider des priorités sans rien voir des couples. Uniquement des
 * agrégats, les retours écrits par les prestataires (nettoyés) et les erreurs serveur ; aucun nom de couple, aucune
 * adresse, aucun contenu Gmail, aucun jeton (même la configuration Google n'est lue que champ par champ).
 */
export async function productSignals(db: Db, now = new Date(), env: Env = process.env) {
  const week = new Date(now.getTime() - 7 * DAY);
  const month = new Date(now.getTime() - 30 * DAY);
  const hour = new Date(now.getTime() - 60 * 60 * 1000);
  const one = async (query: Promise<{ value: unknown }[]>) => Number((await query)[0]?.value ?? 0);
  const open: FeedbackStatus[] = ['nouveau', 'pris_en_charge'];

  const [
    teamsTotal, teamsNew, teamsActive, received, answered, won, bySource, delays,
    google, mailboxStatus, mailboxFresh, mailboxErrors, drafts, sent, quotesByStatus,
    runs, runsFailed, runsCost, openEscalations, violations, sends, feedbackOpen, feedbackLatest, errors,
    phones, rings, recognized,
  ] = await Promise.all([
    one(db.select({ value: count() }).from(teams)),
    one(db.select({ value: count() }).from(teams).where(gte(teams.createdAt, week))),
    one(db.select({ value: sql<number>`count(distinct ${leads.teamId})` }).from(leads).where(gte(leads.updatedAt, week))),
    one(db.select({ value: count() }).from(leads).where(gte(leads.createdAt, week))),
    one(db.select({ value: count() }).from(leads).where(gte(leads.firstResponseAt, week))),
    one(db.select({ value: count() }).from(leads).where(and(eq(leads.status, 'gagne'), gte(leads.updatedAt, week)))),
    db.select({ key: leads.source, value: count() }).from(leads).where(gte(leads.createdAt, week)).groupBy(leads.source),
    db.select({ createdAt: leads.createdAt, firstResponseAt: leads.firstResponseAt }).from(leads)
      .where(and(isNotNull(leads.firstResponseAt), gte(leads.createdAt, month))).limit(5000),
    db.select({
      enabled: destinations.enabled,
      mode: sql<string | null>`${destinations.config}->>'mode'`,
      services: sql<string | null>`${destinations.config}->>'services'`,
      reconnect: sql<string | null>`${destinations.config}->>'reconnect'`,
    }).from(destinations).where(eq(destinations.kind, 'google')),
    db.select({ key: mailboxSyncs.status, value: count() }).from(mailboxSyncs).groupBy(mailboxSyncs.status),
    one(db.select({ value: count() }).from(mailboxSyncs).where(gte(mailboxSyncs.lastSyncAt, hour))),
    db.select({ message: mailboxSyncs.lastError, value: count() }).from(mailboxSyncs)
      .where(and(inArray(mailboxSyncs.status, ['erreur', 'a_reconnecter']), isNotNull(mailboxSyncs.lastError)))
      .groupBy(mailboxSyncs.lastError).orderBy(desc(count())).limit(10),
    one(db.select({ value: count() }).from(leadMessages)
      .where(and(eq(leadMessages.kind, 'draft'), eq(leadMessages.aiGenerated, true), gte(leadMessages.createdAt, week)))),
    one(db.select({ value: count() }).from(leadMessages).where(and(eq(leadMessages.kind, 'sent'), gte(leadMessages.createdAt, week)))),
    db.select({ key: quotes.status, value: count() }).from(quotes).where(gte(quotes.createdAt, week)).groupBy(quotes.status),
    one(db.select({ value: count() }).from(agentRuns).where(gte(agentRuns.startedAt, week))),
    one(db.select({ value: count() }).from(agentRuns).where(and(gte(agentRuns.startedAt, week), inArray(agentRuns.status, ['failed', 'blocked'])))),
    one(db.select({ value: sum(agentRuns.costCents) }).from(agentRuns).where(gte(agentRuns.startedAt, week))),
    one(db.select({ value: count() }).from(escalations).where(eq(escalations.status, 'open'))),
    one(db.select({ value: count() }).from(constitutionViolations).where(gte(constitutionViolations.createdAt, week))),
    db.select({ key: mariagesSends.status, value: count() }).from(mariagesSends).where(gte(mariagesSends.createdAt, week)).groupBy(mariagesSends.status),
    one(db.select({ value: count() }).from(feedback).where(inArray(feedback.status, open))),
    db.select({
      id: feedback.id, type: feedback.kind, message: feedback.message, page: feedback.page, statut: feedback.status,
      note: feedback.agentNote, creeLe: feedback.createdAt,
    }).from(feedback).where(inArray(feedback.status, open)).orderBy(desc(feedback.createdAt), desc(feedback.id)).limit(50),
    db.select({
      route: errorEvents.route, type: errorEvents.kind, message: errorEvents.message, nombre: errorEvents.count,
      premiereFois: errorEvents.firstAt, derniereFois: errorEvents.lastAt,
    }).from(errorEvents).where(gte(errorEvents.lastAt, week)).orderBy(desc(errorEvents.count)).limit(20),
    one(db.select({ value: count() }).from(deviceTokens)),
    one(db.select({ value: count() }).from(callEvents).where(and(eq(callEvents.state, 'sonne'), gte(callEvents.createdAt, week)))),
    one(db.select({ value: count() }).from(callEvents).where(and(eq(callEvents.state, 'sonne'), isNotNull(callEvents.leadId), gte(callEvents.createdAt, week)))),
  ]);

  const linked = google.filter((row) => row.enabled && row.mode === 'oauth');
  const minutes = delays.map((row) => Math.max(0, Math.round((row.firstResponseAt!.getTime() - row.createdAt.getTime()) / 60_000)));
  const local = localAiProvider();

  return {
    genereLe: now.toISOString(),
    periode: { debut: week.toISOString(), fin: now.toISOString() },
    version: {
      commit: env.COMMIT_SHA ?? env.VERCEL_GIT_COMMIT_SHA ?? null,
      environnement: env.NODE_ENV ?? null,
    },
    espaces: { total: teamsTotal, actifs7j: teamsActive, nouveaux7j: teamsNew },
    demandes: {
      recues7j: received,
      repondues7j: answered,
      signees7j: won,
      parSource7j: byKey(bySource),
      delaiMedianReponseMinutes30j: median(minutes),
    },
    google: {
      comptesRelies: linked.length,
      avecGmail: linked.filter((row) => (row.services ?? '').split(/\s+/).includes('gmail')).length,
      aReconnecter: linked.filter((row) => row.reconnect === 'true').length,
      boites: byKey(mailboxStatus),
      boitesTrieesDerniereHeure: mailboxFresh,
      erreursDuTri: mailboxErrors.map((row) => ({ message: scrubPersonalData(row.message ?? ''), boites: Number(row.value) })),
    },
    ia: {
      fournisseur: local?.name ?? (anthropicPaidEnabled(env) ? 'anthropic' : null),
      executions7j: runs,
      echecs7j: runsFailed,
      coutCentimes7j: runsCost,
      escaladesOuvertes: openEscalations,
      violationsConstitution7j: violations,
      brouillons7j: drafts,
      envois7j: sent,
    },
    devis: { crees7jParStatut: byKey(quotesByStatus) },
    mariagesNet: { envois7jParStatut: byKey(sends) },
    telephone: { appareilsRelies: phones, appels7j: rings, appelsReconnus7j: recognized },
    retours: {
      ouverts: feedbackOpen,
      derniers: feedbackLatest.map((row) => ({ ...row, message: scrubPersonalData(row.message, 2000, { firstLine: false }) })),
    },
    erreurs: errors,
  };
}

export type ProductSignals = Awaited<ReturnType<typeof productSignals>>;

// ── Retours des prestataires : la suite donnée par l'équipe produit ─────────────────────────

export const FeedbackAnswerSchema = z.object({
  status: z.enum(['pris_en_charge', 'livre', 'refuse'], { error: 'Statut attendu : pris_en_charge, livre ou refuse.' }),
  note: z.string().trim().max(1000, 'Note de 1 000 caractères au plus.').nullish().transform((value) => value || null),
}).refine((value) => value.status === 'pris_en_charge' || value.note, {
  message: 'Une note est obligatoire pour « livre » et « refuse » : le prestataire la lit dans l’application.',
  path: ['note'],
});

/** Le prestataire voit le statut et la note dans l'application ; seul le retour visé change. */
export async function answerFeedback(db: Db, id: number, input: unknown, now = new Date()) {
  const parsed = FeedbackAnswerSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]?.message ?? 'Réponse invalide.' };
  const [row] = await db.update(feedback).set({ status: parsed.data.status, agentNote: parsed.data.note, updatedAt: now })
    .where(eq(feedback.id, id)).returning({ id: feedback.id, status: feedback.status });
  return row ? { ok: true as const, feedback: row } : { ok: false as const, error: 'Retour introuvable.', notFound: true as const };
}

/** Tous les retours, du plus récent au plus ancien, avec le nom de l'espace : lus dans l'espace fondateur. */
export async function listFeedback(db: Db, limit = 100) {
  return db.select({
    id: feedback.id, teamName: teams.name, kind: feedback.kind, message: feedback.message, page: feedback.page,
    status: feedback.status, agentNote: feedback.agentNote, createdAt: feedback.createdAt,
  }).from(feedback).innerJoin(teams, eq(feedback.teamId, teams.id)).orderBy(desc(feedback.createdAt), desc(feedback.id)).limit(limit);
}
