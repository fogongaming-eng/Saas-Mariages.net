/**
 * Retours des prestataires (« Une idée ? Un souci ? ») : écrits dans l'application, lus par l'équipe produit
 * (agents Paperclip compris, via /api/agents/signaux), qui y répond par un statut et une note que le prestataire voit.
 * Ici, tout est limité à l'équipe du prestataire ; la lecture de tous les retours est dans `lib/admin/service.ts`.
 */
import { and, count, desc, eq, gte } from 'drizzle-orm';
import { z } from 'zod';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import { FEEDBACK_KINDS, feedback, type FeedbackKind, type FeedbackStatus } from '@/lib/db/schema';

type Db = PgDatabase<any, any>;

/** Au plus 10 messages par personne et par heure : de quoi tout dire, pas de quoi inonder l'équipe. */
export const FEEDBACK_LIMIT_PER_HOUR = 10;

export const FeedbackInputSchema = z.object({
  kind: z.enum(FEEDBACK_KINDS, { error: 'Choisissez « Une idée » ou « Un problème ».' }),
  message: z.string({ error: 'Décrivez votre idée ou le problème.' }).trim()
    .min(5, 'Décrivez en quelques mots (5 caractères au moins).')
    .max(2000, '2 000 caractères au plus.'),
  // Page d'où part le message (chemin interne seulement : jamais une adresse externe ni ses paramètres).
  page: z.string().trim().max(200).nullish()
    .transform((value) => (value && /^\/(?!\/)[\w\-/[\]().]*$/.test(value) ? value : null)),
});

export type RecentFeedback = {
  id: number;
  kind: FeedbackKind;
  message: string;
  status: FeedbackStatus;
  agentNote: string | null;
  createdAt: Date;
};

export async function saveFeedback(db: Db, teamId: number, userId: number, input: unknown, now = new Date()) {
  const parsed = FeedbackInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]?.message ?? 'Message incomplet.' };
  const [recent] = await db.select({ value: count() }).from(feedback)
    .where(and(eq(feedback.teamId, teamId), eq(feedback.userId, userId), gte(feedback.createdAt, new Date(now.getTime() - 3_600_000))));
  if (Number(recent?.value ?? 0) >= FEEDBACK_LIMIT_PER_HOUR) {
    return { ok: false as const, error: 'Beaucoup de messages en peu de temps : réessayez dans une heure.' };
  }
  const [row] = await db.insert(feedback).values({ teamId, userId, ...parsed.data }).returning({ id: feedback.id });
  return { ok: true as const, id: row!.id };
}

/** Les derniers retours de l'équipe, avec la suite donnée : le prestataire voit où en est chacun. */
export async function feedbackForTeam(db: Db, teamId: number, limit = 5): Promise<RecentFeedback[]> {
  return db.select({
    id: feedback.id, kind: feedback.kind, message: feedback.message, status: feedback.status,
    agentNote: feedback.agentNote, createdAt: feedback.createdAt,
  }).from(feedback).where(eq(feedback.teamId, teamId)).orderBy(desc(feedback.createdAt), desc(feedback.id)).limit(limit);
}
