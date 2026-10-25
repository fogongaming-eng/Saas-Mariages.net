import 'server-only';

// Retours des prestataires : une idée ou un problème, écrit dans l'application. L'équipe produit
// (agents Paperclip compris) les lit via /api/agents/signaux et y répond par un statut.

import { and, desc, eq } from 'drizzle-orm';
import { z } from '@/lib/zod';
import { db } from '@/lib/db/drizzle';
import { FEEDBACK_KINDS, FEEDBACK_STATUSES, feedback, type FeedbackStatus } from '@/lib/db/schema';

export const feedbackInputSchema = z.object({
  kind: z.enum(FEEDBACK_KINDS, { message: 'Choisissez « Idée » ou « Problème ».' }),
  message: z.string().trim().min(5, 'Décrivez en quelques mots (5 caractères minimum).').max(2000, '2 000 caractères maximum.'),
  page: z.string().trim().max(200).optional().transform((value) => (value && value.startsWith('/') ? value : null)),
});

export async function saveFeedback(teamId: number, userId: number | null, input: z.infer<typeof feedbackInputSchema>) {
  const [row] = await db.insert(feedback).values({ teamId, userId, kind: input.kind, message: input.message, page: input.page ?? null }).returning();
  return row;
}

export const feedbackForTeam = (teamId: number, limit = 5) =>
  db.select({ id: feedback.id, kind: feedback.kind, message: feedback.message, status: feedback.status, agentNote: feedback.agentNote, createdAt: feedback.createdAt })
    .from(feedback).where(eq(feedback.teamId, teamId)).orderBy(desc(feedback.createdAt)).limit(limit);

export const feedbackStatusSchema = z.object({
  status: z.enum(FEEDBACK_STATUSES),
  note: z.string().trim().max(1000).optional().transform((value) => value || null),
});

/** Mise à jour par l'équipe produit : le prestataire voit le statut et la note dans l'application. */
export async function updateFeedbackStatus(id: number, status: FeedbackStatus, note: string | null) {
  const [row] = await db.update(feedback).set({ status, agentNote: note, updatedAt: new Date() }).where(and(eq(feedback.id, id))).returning({ id: feedback.id, status: feedback.status });
  return row ?? null;
}
