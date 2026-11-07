import 'server-only';

import { and, desc, eq, isNotNull, ne } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { leads, quotes } from '@/lib/db/schema';
import { teamMembersOf } from '@/lib/production/service';
import type { NewTaskData } from '@/components/app/production/new-task-dialog';

/** Ce qu'il faut pour « + Nouvelle tâche » : les profils de l'équipe, les clients en cours et leurs devis. */
export async function newTaskData(teamId: number, me: number): Promise<NewTaskData> {
  const [members, clients, quoteRows] = await Promise.all([
    teamMembersOf(teamId),
    db.select({ id: leads.id, name: leads.coupleName, eventDate: leads.weddingDate }).from(leads)
      .where(and(eq(leads.teamId, teamId), ne(leads.status, 'perdu'))).orderBy(desc(leads.updatedAt)).limit(300),
    db.select({ id: quotes.id, leadId: quotes.leadId, status: quotes.status, createdAt: quotes.createdAt }).from(quotes)
      .where(and(eq(quotes.teamId, teamId), isNotNull(quotes.leadId))).orderBy(desc(quotes.createdAt)).limit(600),
  ]);
  return {
    me,
    members: members.map((member) => ({ userId: member.userId, name: member.name, job: member.job })),
    clients: clients.sort((a, b) => a.name.localeCompare(b.name, 'fr')),
    quotes: quoteRows.map((quote) => ({ id: quote.id, leadId: quote.leadId!, status: quote.status, createdAt: quote.createdAt.toISOString() })),
  };
}
