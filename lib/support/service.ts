import 'server-only';

import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/lib/db/drizzle';
import { SUPPORT_STATUSES, SUPPORT_TOPICS, supportMessages, supportTickets, teams, users, type SupportStatus } from '@/lib/db/schema';

export class SupportError extends Error {}

export const STATUS_LABELS: Record<SupportStatus, string> = {
  nouveau: 'Nouveau',
  en_attente: 'En attente',
  en_cours: 'En cours',
  attente_utilisateur: 'En attente de votre réponse',
  resolu: 'Résolu',
};

const TicketInput = z.object({
  subject: z.string().trim().min(3, 'Donnez un titre à votre demande (3 caractères au moins).').max(160, 'Titre trop long (160 caractères au plus).'),
  message: z.string().trim().min(10, 'Décrivez votre demande en quelques mots (10 caractères au moins).').max(5000, 'Message trop long (5 000 caractères au plus).'),
  topic: z.enum(SUPPORT_TOPICS).default('autre'),
  page: z.string().trim().max(200).optional().transform((value) => (value && value.startsWith('/') ? value : null)),
  /** Réponse de l'assistant d'aide déjà donnée, gardée dans la demande pour que l'équipe voie ce qui a été proposé. */
  assistant: z.string().trim().max(3000).optional(),
});

const MessageInput = z.string().trim().min(1, 'Écrivez votre message.').max(5000, 'Message trop long (5 000 caractères au plus).');

/** Nouvelle demande d'assistance, avec son premier message (et la réponse de l'assistant si elle a été donnée). */
export async function createTicket(actor: { teamId: number; userId: number }, raw: z.input<typeof TicketInput>) {
  const parsed = TicketInput.safeParse(raw);
  if (!parsed.success) throw new SupportError(parsed.error.issues[0]?.message ?? 'Demande invalide.');
  const input = parsed.data;
  // Garde-fou contre les envois en rafale : 10 demandes ouvertes au plus par espace.
  const [{ open } = { open: 0 }] = await db.select({ open: sql<number>`count(*)::int` }).from(supportTickets)
    .where(and(eq(supportTickets.teamId, actor.teamId), inArray(supportTickets.status, ['nouveau', 'en_attente', 'en_cours', 'attente_utilisateur'])));
  if (Number(open) >= 10) throw new SupportError('Vous avez déjà 10 demandes en cours : répondez-y ou attendez leur résolution avant d’en ouvrir une autre.');
  const [ticket] = await db.insert(supportTickets).values({
    teamId: actor.teamId, userId: actor.userId, subject: input.subject, topic: input.topic, page: input.page,
  }).returning();
  const messages: (typeof supportMessages.$inferInsert)[] = [];
  if (input.assistant) messages.push({ ticketId: ticket!.id, teamId: actor.teamId, author: 'assistant', body: input.assistant });
  messages.push({ ticketId: ticket!.id, teamId: actor.teamId, author: 'utilisateur', authorUserId: actor.userId, body: input.message });
  await db.insert(supportMessages).values(messages);
  return ticket!;
}

/** Demandes de cet espace, les plus récentes d'abord. */
export async function listTickets(teamId: number) {
  return db.select().from(supportTickets).where(eq(supportTickets.teamId, teamId)).orderBy(desc(supportTickets.updatedAt), desc(supportTickets.id)).limit(100);
}

/** Une demande et sa conversation (jamais celle d'un autre espace). */
export async function ticketDetail(teamId: number, ticketId: number) {
  const [ticket] = await db.select().from(supportTickets).where(and(eq(supportTickets.teamId, teamId), eq(supportTickets.id, ticketId))).limit(1);
  if (!ticket) return null;
  const messages = await db.select().from(supportMessages).where(and(eq(supportMessages.teamId, teamId), eq(supportMessages.ticketId, ticketId)))
    .orderBy(asc(supportMessages.createdAt), asc(supportMessages.id));
  return { ticket, messages };
}

/** Le prestataire répond : la demande repasse « en attente » de l'équipe (une demande résolue se rouvre). */
export async function replyAsUser(actor: { teamId: number; userId: number }, ticketId: number, body: string) {
  const text = MessageInput.safeParse(body);
  if (!text.success) throw new SupportError(text.error.issues[0]?.message ?? 'Message invalide.');
  const detail = await ticketDetail(actor.teamId, ticketId);
  if (!detail) throw new SupportError('Cette demande n’existe pas dans votre espace.');
  await db.insert(supportMessages).values({ ticketId, teamId: actor.teamId, author: 'utilisateur', authorUserId: actor.userId, body: text.data });
  await db.update(supportTickets).set({ status: 'en_attente', updatedAt: new Date() }).where(and(eq(supportTickets.id, ticketId), eq(supportTickets.teamId, actor.teamId)));
}

/** Le prestataire indique que c'est réglé. */
export async function closeAsUser(teamId: number, ticketId: number) {
  const updated = await db.update(supportTickets).set({ status: 'resolu', updatedAt: new Date() })
    .where(and(eq(supportTickets.id, ticketId), eq(supportTickets.teamId, teamId))).returning({ id: supportTickets.id });
  if (!updated.length) throw new SupportError('Cette demande n’existe pas dans votre espace.');
}

// ── Espace fondateur (ADMIN_EMAILS) : toutes les demandes, réponses et états ──────────────────

/** Toutes les demandes, à traiter d'abord (réservé à l'espace fondateur, contrôlé par l'appelant). */
export async function adminListTickets(filter: { status?: SupportStatus } = {}) {
  const rows = await db.select({ ticket: supportTickets, team: teams.name, email: users.email }).from(supportTickets)
    .innerJoin(teams, eq(teams.id, supportTickets.teamId)).leftJoin(users, eq(users.id, supportTickets.userId))
    .where(filter.status ? eq(supportTickets.status, filter.status) : undefined)
    .orderBy(desc(supportTickets.updatedAt)).limit(200);
  const rank: Record<SupportStatus, number> = { nouveau: 0, en_attente: 1, en_cours: 2, attente_utilisateur: 3, resolu: 4 };
  return rows.sort((a, b) => rank[a.ticket.status] - rank[b.ticket.status] || b.ticket.updatedAt.getTime() - a.ticket.updatedAt.getTime());
}

export async function adminTicketDetail(ticketId: number) {
  const [row] = await db.select({ ticket: supportTickets, team: teams.name, email: users.email }).from(supportTickets)
    .innerJoin(teams, eq(teams.id, supportTickets.teamId)).leftJoin(users, eq(users.id, supportTickets.userId))
    .where(eq(supportTickets.id, ticketId)).limit(1);
  if (!row) return null;
  const messages = await db.select().from(supportMessages).where(eq(supportMessages.ticketId, ticketId)).orderBy(asc(supportMessages.createdAt), asc(supportMessages.id));
  return { ...row, messages };
}

/** L'équipe répond : la demande attend la réponse du prestataire (ou reste à l'état choisi). */
export async function adminReply(ticketId: number, body: string, status: SupportStatus = 'attente_utilisateur') {
  const text = MessageInput.safeParse(body);
  if (!text.success) throw new SupportError(text.error.issues[0]?.message ?? 'Message invalide.');
  const [ticket] = await db.select({ teamId: supportTickets.teamId }).from(supportTickets).where(eq(supportTickets.id, ticketId)).limit(1);
  if (!ticket) throw new SupportError('Demande introuvable.');
  await db.insert(supportMessages).values({ ticketId, teamId: ticket.teamId, author: 'support', body: text.data });
  await db.update(supportTickets).set({ status: z.enum(SUPPORT_STATUSES).parse(status), updatedAt: new Date() }).where(eq(supportTickets.id, ticketId));
}

export async function adminSetStatus(ticketId: number, status: SupportStatus) {
  const parsed = z.enum(SUPPORT_STATUSES).safeParse(status);
  if (!parsed.success) throw new SupportError('État inconnu.');
  const updated = await db.update(supportTickets).set({ status: parsed.data, updatedAt: new Date() }).where(eq(supportTickets.id, ticketId)).returning({ id: supportTickets.id });
  if (!updated.length) throw new SupportError('Demande introuvable.');
}
