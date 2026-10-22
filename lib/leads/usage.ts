import { and, eq, sql } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { usageCounters } from '@/lib/db/schema';
import { currentMonth } from '@/lib/plans';

type Database = typeof db;

/** Incrémente un compteur mensuel si la limite le permet. L'UPDATE conditionnel est atomique. */
export async function consumeUsage(
  teamId: number,
  metric: 'aiDrafts' | 'leads',
  limit: number | null,
  database: Database = db,
): Promise<boolean> {
  const month = currentMonth();
  await database.insert(usageCounters).values({ teamId, month }).onConflictDoNothing();
  const column = metric === 'aiDrafts' ? usageCounters.aiDrafts : usageCounters.leads;
  const updated = await database
    .update(usageCounters)
    .set({ [metric]: sql`${column} + 1` })
    .where(and(
      eq(usageCounters.teamId, teamId),
      eq(usageCounters.month, month),
      limit === null ? undefined : sql`${column} < ${limit}`,
    ))
    .returning({ id: usageCounters.id });
  return updated.length > 0;
}

export async function releaseUsage(teamId: number, metric: 'aiDrafts' | 'leads', database: Database = db) {
  const column = metric === 'aiDrafts' ? usageCounters.aiDrafts : usageCounters.leads;
  await database
    .update(usageCounters)
    .set({ [metric]: sql`greatest(${column} - 1, 0)` })
    .where(and(eq(usageCounters.teamId, teamId), eq(usageCounters.month, currentMonth())));
}
