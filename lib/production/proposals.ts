import 'server-only';

import { and, desc, eq, isNull, notExists } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { leads, quotes, workTasks } from '@/lib/db/schema';

export type TaskProposal = { quoteId: number; leadId: number; client: string; eventDate: string | null; totalCents: number };

/**
 * Devis signés dont les tâches ne sont pas encore préparées (aucune tâche ne les cite) et sans « Non merci » : Aumatly
 * propose de les préparer. Rien n'est créé avant la relecture et l'envoi par la coordination.
 */
export async function taskProposals(teamId: number, limit = 5): Promise<TaskProposal[]> {
  return db.select({ quoteId: quotes.id, leadId: quotes.leadId, client: leads.coupleName, eventDate: leads.weddingDate, totalCents: quotes.totalCents })
    .from(quotes)
    .innerJoin(leads, and(eq(leads.id, quotes.leadId), eq(leads.teamId, teamId)))
    .where(and(
      eq(quotes.teamId, teamId),
      eq(quotes.status, 'SIGNÉ'),
      isNull(quotes.tasksDeclinedAt),
      notExists(db.select({ id: workTasks.id }).from(workTasks).where(and(eq(workTasks.teamId, teamId), eq(workTasks.quoteId, quotes.id), isNull(workTasks.deletedAt)))),
    ))
    .orderBy(desc(quotes.createdAt))
    .limit(limit);
}

/** « Non merci » : la proposition de ce devis ne revient pas (les tâches restent possibles à la main). */
export async function declineTaskProposal(teamId: number, quoteId: number): Promise<boolean> {
  const updated = await db.update(quotes).set({ tasksDeclinedAt: new Date() })
    .where(and(eq(quotes.teamId, teamId), eq(quotes.id, quoteId))).returning({ id: quotes.id });
  return updated.length > 0;
}
