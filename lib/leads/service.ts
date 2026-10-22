import 'server-only';

import { randomBytes, randomUUID } from 'node:crypto';
import { and, asc, desc, eq, inArray, isNotNull, lte, sql } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import {
  activityLogs, ActivityType, blockedDates, businessProfiles, leadMessages, leads, teams, templates, usageCounters,
  type Lead, type NewLead, type Team,
} from '@/lib/db/schema';
import { aiConfigured, generateDraft } from '@/lib/ai/draft';
import { draftWithControl } from '@/lib/control/draft-agent';
import { drizzleControlStore } from '@/lib/control/store';
import { currentPolicy } from '@/lib/control/runner';
import { activeInstructions } from '@/lib/messaging/telegram';
import { emitLeadEvent } from '@/lib/connector/notify';
import { signalLead, startLeadWorkflow } from '@/lib/workflows/lead';
import { ollamaConfig } from '@/lib/ai/ollama';
import { compileKnowledge, knowledgeToPrompt, type KnowledgeLead } from '@/lib/ai/knowledge';
import { emailConfigured, sendEmail } from '@/lib/email';
import { currentMonth, planForTeam } from '@/lib/plans';
import { renderTemplate } from '@/lib/leads/render';

const DAY = 24 * 60 * 60 * 1000;
export const FOLLOW_UP_STATUSES = ['repondu', 'devis'] as const;

export async function ensureInboundToken(team: Pick<Team, 'id' | 'inboundToken'>): Promise<string> {
  if (team.inboundToken) return team.inboundToken;
  const token = randomBytes(12).toString('hex');
  await db.update(teams).set({ inboundToken: token }).where(eq(teams.id, team.id));
  return token;
}

/**
 * Adresse de réception d'un espace. Deux réglages possibles :
 * - INBOUND_EMAIL_ADDRESS : adresse fournie par le service de réception, sans domaine à acheter
 *   (ex. l'adresse gratuite de Postmark « abc123@inbound.postmarkapp.com » → abc123+<jeton>@…) ;
 * - INBOUND_EMAIL_DOMAIN : votre propre domaine (→ demandes+<jeton>@domaine).
 */
export function inboundAddress(token: string): string | null {
  // Boîte Gmail du projet (gratuit, sans domaine) : boite+<jeton>@gmail.com
  const address = (process.env.INBOUND_EMAIL_ADDRESS || process.env.GMAIL_USER)?.trim();
  if (address?.includes('@')) {
    const [local, domain] = address.split('@');
    return `${local}+${token}@${domain}`;
  }
  const domain = process.env.INBOUND_EMAIL_DOMAIN;
  return domain ? `demandes+${token}@${domain}` : null;
}

/** Incrémente un compteur mensuel si la limite le permet. Atomique : deux requêtes simultanées ne dépassent pas la limite. */
export async function consumeUsage(teamId: number, metric: 'aiDrafts' | 'leads', limit: number | null): Promise<boolean> {
  const month = currentMonth();
  await db.insert(usageCounters).values({ teamId, month }).onConflictDoNothing();
  const column = metric === 'aiDrafts' ? usageCounters.aiDrafts : usageCounters.leads;
  const updated = await db
    .update(usageCounters)
    .set({ [metric]: sql`${column} + 1` })
    .where(and(eq(usageCounters.teamId, teamId), eq(usageCounters.month, month), limit === null ? undefined : sql`${column} < ${limit}`))
    .returning({ id: usageCounters.id });
  return updated.length > 0;
}

export async function releaseUsage(teamId: number, metric: 'aiDrafts' | 'leads') {
  const column = metric === 'aiDrafts' ? usageCounters.aiDrafts : usageCounters.leads;
  await db
    .update(usageCounters)
    .set({ [metric]: sql`greatest(${column} - 1, 0)` })
    .where(and(eq(usageCounters.teamId, teamId), eq(usageCounters.month, currentMonth())));
}

export async function getUsage(teamId: number) {
  const rows = await db.select().from(usageCounters).where(and(eq(usageCounters.teamId, teamId), eq(usageCounters.month, currentMonth()))).limit(1);
  return { aiDrafts: rows[0]?.aiDrafts ?? 0, leads: rows[0]?.leads ?? 0 };
}

export async function isDateBlocked(teamId: number, day: string | null | undefined): Promise<boolean> {
  if (!day) return false;
  const rows = await db.select({ id: blockedDates.id }).from(blockedDates).where(and(eq(blockedDates.teamId, teamId), eq(blockedDates.day, day))).limit(1);
  return rows.length > 0;
}

async function logActivity(teamId: number, action: ActivityType, userId: number | null = null) {
  await db.insert(activityLogs).values({ teamId, userId, action });
}

export type LeadInput = Pick<NewLead, 'coupleName' | 'email' | 'phone' | 'weddingDate' | 'guests' | 'location' | 'budget' | 'message'> & { sourceUrl?: string | null };

/**
 * Enregistre une demande (formulaire, e-mail reçu ou import). Renvoie null si `externalId`
 * a déjà été reçu : un même e-mail transféré deux fois ne crée pas de doublon.
 */
export async function createLead(team: Team, input: LeadInput, options: { source: string; externalId?: string | null; userId?: number | null }): Promise<Lead | null> {
  const dateConflict = await isDateBlocked(team.id, input.weddingDate);
  const [lead] = await db
    .insert(leads)
    .values({ ...input, teamId: team.id, source: options.source, externalId: options.externalId ?? null, dateConflict, lastContactAt: new Date() })
    .onConflictDoNothing({ target: [leads.teamId, leads.externalId] })
    .returning();
  if (!lead) return null;

  if (input.message) {
    await db.insert(leadMessages).values({ teamId: team.id, leadId: lead.id, kind: 'received', body: input.message, externalId: options.externalId ?? null }).onConflictDoNothing();
  }
  await consumeUsage(team.id, 'leads', null);
  await logActivity(team.id, ActivityType.LEAD_RECEIVED, options.userId ?? null);
  return lead;
}

export async function getLeadForTeam(teamId: number, leadId: number) {
  const rows = await db.select().from(leads).where(and(eq(leads.id, leadId), eq(leads.teamId, teamId))).limit(1);
  return rows[0] ?? null;
}

export async function getLeadMessages(teamId: number, leadId: number) {
  return db.select().from(leadMessages).where(and(eq(leadMessages.teamId, teamId), eq(leadMessages.leadId, leadId))).orderBy(asc(leadMessages.createdAt), asc(leadMessages.id));
}

export type DraftOutcome =
  | { ok: true; checks: string[]; subject: string; body: string; plan: string[]; autoSendAllowed: boolean }
  | { ok: false; error: string; quota?: boolean };


/**
 * Mémoire de l'IA : compile automatiquement l'historique du prestataire (demandes, messages, issues)
 * en enseignements (délais, taux de signature, questions fréquentes, réponses gagnantes).
 */
export async function buildKnowledgeText(teamId: number): Promise<string> {
  try {
    const rows = await db.select().from(leads).where(eq(leads.teamId, teamId)).orderBy(desc(leads.createdAt)).limit(300);
    if (rows.length < 3) return '';
    const messages = await db
      .select({ leadId: leadMessages.leadId, kind: leadMessages.kind, body: leadMessages.body, createdAt: leadMessages.createdAt, isFollowUp: leadMessages.isFollowUp })
      .from(leadMessages)
      .where(and(eq(leadMessages.teamId, teamId), inArray(leadMessages.leadId, rows.map((row) => row.id)), inArray(leadMessages.kind, ['received', 'sent'])));
    const byLead = new Map<number, KnowledgeLead['messages']>();
    for (const message of messages) {
      const list = byLead.get(message.leadId) ?? [];
      list.push({ kind: message.kind as 'received' | 'sent', body: message.body, createdAt: message.createdAt, isFollowUp: message.isFollowUp });
      byLead.set(message.leadId, list);
    }
    return knowledgeToPrompt(compileKnowledge(rows.map((row) => ({
      status: row.status, budget: row.budget, signedAmount: row.signedAmount, createdAt: row.createdAt, firstResponseAt: row.firstResponseAt,
      messages: byLead.get(row.id) ?? [],
    }))));
  } catch (error) {
    console.error('Mémoire IA', error);
    return '';
  }
}

/**
 * Prépare un brouillon IA et le range dans la conversation (remplace le brouillon précédent).
 * Passe par le plan de contrôle (CONSTITUTION.md) : plafonds, arrêt d'urgence, garde-fous, trace.
 * `idempotencyKey` : obligatoire pour les traitements automatiques (une seule exécution par événement).
 */
export async function createAiDraft(
  team: Team, lead: Lead, mode: 'reponse' | 'relance', instruction?: string, options: { idempotencyKey?: string } = {},
): Promise<DraftOutcome> {
  const plan = planForTeam(team);
  const metered = !ollamaConfig(); // l'IA locale est gratuite : pas de quota
  if (metered && !(await consumeUsage(team.id, 'aiDrafts', plan.aiDraftsPerMonth))) {
    return { ok: false, quota: true, error: `Vous avez utilisé vos ${plan.aiDraftsPerMonth} réponses IA du mois (forfait ${plan.name}).` };
  }
  const [profileRows, history, knowledge, instructions] = await Promise.all([
    db.select().from(businessProfiles).where(eq(businessProfiles.teamId, team.id)).limit(1),
    getLeadMessages(team.id, lead.id),
    buildKnowledgeText(team.id),
    activeInstructions(db, team.id).catch(() => []),
  ]);
  const profile = profileRows[0] ?? null;
  const conversation = history.filter((message) => message.kind !== 'draft');
  const lastReceived = [...conversation].reverse().find((message) => message.kind === 'received')?.body ?? lead.message;

  const result = await draftWithControl(drizzleControlStore(db), {
    teamId: team.id,
    lead,
    profile,
    mode,
    dateBlocked: lead.dateConflict,
    lastReceived,
    idempotencyKey: options.idempotencyKey ?? `manuel:${mode}:lead:${lead.id}:${randomUUID()}`,
  }, (correction) => generateDraft({
    teamName: team.name, profile, lead, history: conversation, dateBlocked: lead.dateConflict, mode, knowledge,
    consignes: instructions.map((row) => row.text),
    instruction: [instruction, correction].filter(Boolean).join('\n') || undefined,
  }));
  if (!result.ok) {
    if (metered) await releaseUsage(team.id, 'aiDrafts');
    return { ok: false, error: result.error };
  }
  const { draft } = result;
  await db.delete(leadMessages).where(and(eq(leadMessages.leadId, lead.id), eq(leadMessages.kind, 'draft')));
  await db.insert(leadMessages).values({
    teamId: team.id, leadId: lead.id, kind: 'draft', subject: draft.subject, body: draft.body,
    aiGenerated: true, isFollowUp: mode === 'relance',
  });
  return { ok: true, checks: draft.checks, subject: draft.subject, body: draft.body, plan: draft.plan, autoSendAllowed: result.autoSendAllowed };
}

/** L'agent de rédaction peut-il envoyer sans validation humaine ? (profil de fonctionnement, CONSTITUTION.md article 14) */
export async function aiAutoSendAllowed(): Promise<boolean> {
  try {
    return (await currentPolicy(drizzleControlStore(db), 'redaction')).autoSendAllowed;
  } catch {
    return false;
  }
}

/**
 * Traitement automatique d'une nouvelle demande : l'IA prépare la réponse ; si l'envoi automatique est
 * activé et que tout est sûr (e-mail du couple connu, date libre, rien à vérifier), elle part par e-mail.
 * Sinon le brouillon attend la relecture du professionnel.
 */
export async function handleNewLead(team: Team, lead: Lead) {
  // 1. Notification « À traiter » + prévenir les destinations (Discord, Telegram…) via le connecteur.
  await emitLeadEvent(team, lead, 'lead.created');
  // Avec Temporal, le cycle de vie complet (brouillon, validation, rappels, relances) est confié au workflow.
  if (await startLeadWorkflow(team.id, lead.id)) return;
  if ((!team.autoDraft && !team.autoReply) || !aiConfigured() || !lead.message) return;
  // 2. L'IA prépare la réponse et son plan.
  const draft = await createAiDraft(team, lead, 'reponse', undefined, { idempotencyKey: `auto:reponse:lead:${lead.id}` });
  if (!draft.ok) return;
  await emitLeadEvent(team, lead, 'draft.ready', { draft: { subject: draft.subject, body: draft.body, plan: draft.plan } });
  // 3. Envoi automatique seulement si tout est sûr ; sinon le brouillon attend le professionnel.
  // Le profil de l'agent (prudent par défaut) doit aussi autoriser l'envoi sans validation.
  if (!team.autoReply || !draft.autoSendAllowed || !lead.email || lead.dateConflict || draft.checks.length > 0 || !emailConfigured()) return;
  await sendLeadEmail(team, lead, { subject: draft.subject, body: draft.body, isFollowUp: false, aiGenerated: true }, null);
}

function nextFollowUp(team: Pick<Team, 'followUpDays'>, alreadySent: number, from = new Date()): Date | null {
  const days = team.followUpDays?.[alreadySent];
  return typeof days === 'number' && days > 0 ? new Date(from.getTime() + days * DAY) : null;
}

/** Enregistre un message envoyé (par Aumatly ou depuis la messagerie du pro) et planifie la relance suivante. */
export async function recordSentMessage(team: Team, lead: Lead, message: { subject: string | null; body: string; isFollowUp: boolean; aiGenerated: boolean }, userId: number | null) {
  const now = new Date();
  const followUpCount = message.isFollowUp ? lead.followUpCount + 1 : 0;
  await db.delete(leadMessages).where(and(eq(leadMessages.leadId, lead.id), eq(leadMessages.kind, 'draft')));
  await db.insert(leadMessages).values({ teamId: team.id, leadId: lead.id, kind: 'sent', subject: message.subject, body: message.body, aiGenerated: message.aiGenerated, isFollowUp: message.isFollowUp });
  const status = lead.status === 'nouveau' ? 'repondu' : lead.status;
  await db.update(leads).set({
    status,
    followUpCount,
    nextFollowUpAt: (FOLLOW_UP_STATUSES as readonly string[]).includes(status) ? nextFollowUp(team, followUpCount, now) : null,
    firstResponseAt: lead.firstResponseAt ?? now,
    lastContactAt: now,
    updatedAt: now,
  }).where(eq(leads.id, lead.id));
  await logActivity(team.id, message.isFollowUp ? ActivityType.FOLLOW_UP_SENT : ActivityType.REPLY_SENT, userId);
  await emitLeadEvent(team, { ...lead, status }, 'reply.sent');
  await signalLead(team.id, lead.id, 'envoye');
}

/** Envoie par e-mail via la plateforme si possible ; sinon l'appelant propose l'envoi depuis la messagerie du pro. */
export async function sendLeadEmail(team: Team, lead: Lead, message: { subject: string; body: string; isFollowUp: boolean; aiGenerated: boolean }, userId: number | null) {
  if (!lead.email) return { ok: false as const, error: 'Cette demande n’a pas d’adresse e-mail.' };
  if (!emailConfigured()) return { ok: false as const, error: 'L’envoi d’e-mails n’est pas configuré (boîte Gmail du projet : GMAIL_USER et GMAIL_APP_PASSWORD).' };
  const profile = (await db.select().from(businessProfiles).where(eq(businessProfiles.teamId, team.id)).limit(1))[0];
  const sent = await sendEmail({ to: lead.email, subject: message.subject, text: message.body, fromName: team.name, replyTo: profile?.replyEmail });
  if (!sent.ok) return { ok: false as const, error: 'L’e-mail n’a pas pu être envoyé. Réessayez ou envoyez-le depuis votre messagerie.' };
  await recordSentMessage(team, lead, message, userId);
  return { ok: true as const };
}

/** Un nouveau message du couple arrête la séquence de relance. */
export async function recordReceivedMessage(team: Team, lead: Lead, body: string, externalId: string | null = null): Promise<boolean> {
  const inserted = await db.insert(leadMessages).values({ teamId: team.id, leadId: lead.id, kind: 'received', body, externalId }).onConflictDoNothing().returning({ id: leadMessages.id });
  if (inserted.length === 0) return false;
  await db.update(leads).set({ nextFollowUpAt: null, lastContactAt: new Date(), updatedAt: new Date() }).where(eq(leads.id, lead.id));
  await signalLead(team.id, lead.id, 'coupleARepondu');
  return true;
}

export async function updateLeadStatus(team: Team, lead: Lead, status: Lead['status'], signedAmount: number | null, userId: number) {
  const following = (FOLLOW_UP_STATUSES as readonly string[]).includes(status);
  await db.update(leads).set({
    status,
    signedAmount: status === 'gagne' ? signedAmount : lead.signedAmount,
    nextFollowUpAt: following ? lead.nextFollowUpAt ?? nextFollowUp(team, lead.followUpCount) : null,
    updatedAt: new Date(),
  }).where(eq(leads.id, lead.id));
  if (status === 'gagne') await logActivity(team.id, ActivityType.LEAD_WON, userId);
  if (status === 'gagne' || status === 'perdu') await signalLead(team.id, lead.id, 'cloturer');
}

/**
 * Tâche planifiée : envoie les relances arrivées à échéance pour les équipes qui ont activé
 * l'envoi automatique (et dont le forfait le permet). Les autres restent dans « À faire ».
 */
export async function notifyDueFollowUps(now = new Date()) {
  const due = await db
    .select({ lead: leads, team: teams })
    .from(leads)
    .innerJoin(teams, eq(leads.teamId, teams.id))
    .where(and(isNotNull(leads.nextFollowUpAt), lte(leads.nextFollowUpAt, now), inArray(leads.status, [...FOLLOW_UP_STATUSES]), eq(teams.autoFollowUp, false)))
    .limit(200);
  for (const { lead, team } of due) await emitLeadEvent(team, lead, 'followup.due');
  return due.length;
}

export async function processDueFollowUps(now = new Date()) {
  const due = await db
    .select({ lead: leads, team: teams })
    .from(leads)
    .innerJoin(teams, eq(leads.teamId, teams.id))
    .where(and(isNotNull(leads.nextFollowUpAt), lte(leads.nextFollowUpAt, now), inArray(leads.status, [...FOLLOW_UP_STATUSES]), eq(teams.autoFollowUp, true)))
    .orderBy(asc(leads.nextFollowUpAt))
    .limit(200);

  let sent = 0;
  let skipped = 0;
  for (const { lead, team } of due) {
    if (!planForTeam(team).autoFollowUp || !lead.email || !emailConfigured()) { skipped++; continue; }
    const template = (await db.select().from(templates).where(and(eq(templates.teamId, team.id), eq(templates.kind, 'relance'))).orderBy(desc(templates.createdAt)).limit(1))[0];
    let subject: string;
    let body: string;
    let aiGenerated = false;
    if (template) {
      const profile = (await db.select().from(businessProfiles).where(eq(businessProfiles.teamId, team.id)).limit(1))[0];
      subject = renderTemplate(template.subject, lead, { name: team.name, signature: profile?.signature });
      body = renderTemplate(template.body, lead, { name: team.name, signature: profile?.signature });
    } else {
      const draft = await createAiDraft(team, lead, 'relance', undefined, { idempotencyKey: `auto:relance:lead:${lead.id}:${lead.followUpCount}` });
      // Article 7 : un brouillon avec un point à vérifier attend le prestataire, il ne part jamais seul.
      if (!draft.ok || !draft.autoSendAllowed || draft.checks.length > 0) { skipped++; continue; }
      const saved = (await db.select().from(leadMessages).where(and(eq(leadMessages.leadId, lead.id), eq(leadMessages.kind, 'draft'))).limit(1))[0];
      if (!saved) { skipped++; continue; }
      subject = saved.subject ?? `Suite à votre demande — ${team.name}`;
      body = saved.body;
      aiGenerated = true;
    }
    const result = await sendLeadEmail(team, lead, { subject, body, isFollowUp: true, aiGenerated }, null);
    if (result.ok) sent++; else skipped++;
  }
  return { due: due.length, sent, skipped };
}
