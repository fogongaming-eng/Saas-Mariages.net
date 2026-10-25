import 'server-only';

import { and, desc, eq, notInArray } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { leads, type Team } from '@/lib/db/schema';
import { syncLeadToGoogle } from './sync';

/** Demandes en cours (non signées, non perdues) envoyées vers l'agenda et le tableur après la liaison. */
export async function backfillOpenLeads(team: Pick<Team, 'id' | 'name'>, limit = 50) {
  const open = await db.select().from(leads)
    .where(and(eq(leads.teamId, team.id), notInArray(leads.status, ['gagne', 'perdu'])))
    .orderBy(desc(leads.createdAt)).limit(limit);
  let synced = 0;
  // Du plus ancien au plus récent : le tableur reste dans l'ordre d'arrivée.
  for (const lead of open.reverse()) {
    if (lead.source === 'exemple') continue;
    const report = await syncLeadToGoogle(team, lead, fetch, { journal: false });
    if (report.reconnect) break;
    if (report.calendar || report.sheets) synced++;
  }
  return synced;
}
