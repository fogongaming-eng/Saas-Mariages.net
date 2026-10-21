/**
 * Espace fondateur (repris de l'esprit du tableau de bord admin d'Open SaaS, MIT) : vue d'ensemble de la plateforme.
 * C'est la seule partie du code qui lit plusieurs équipes à la fois ; elle est réservée aux adresses de ADMIN_EMAILS
 * et n'écrit jamais dans les données d'un prestataire (seulement « message lu »).
 */
import { and, count, desc, eq, gte, inArray, isNull, max, sql, sum } from 'drizzle-orm';
import { z } from 'zod';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import { agentRuns, constitutionViolations, contactMessages, escalations, leads, teamMembers, teams, users } from '@/lib/db/schema';
import { PAID_STATUSES } from '@/lib/payments/billing';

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
