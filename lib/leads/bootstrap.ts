import 'server-only';

import { and, eq, notInArray } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { leads, teams } from '@/lib/db/schema';
import { startLeadWorkflow } from '@/lib/workflows/lead';
import { startOpenLeadWorkflows } from './bootstrap-logic';

/**
 * Au démarrage du worker : chaque demande ouverte reçoit son workflow (déjà existant = conservé).
 * Ainsi les demandes reçues avant Temporal sont suivies elles aussi, sans doublon.
 */
export async function bootstrapLeadWorkflows(): Promise<number> {
  const teamRows = await db.select({ id: teams.id }).from(teams);
  return startOpenLeadWorkflows(
    teamRows.map(({ id }) => id),
    async (teamId) => db.select({ id: leads.id }).from(leads).where(and(
      eq(leads.teamId, teamId),
      notInArray(leads.status, ['gagne', 'perdu']),
    )),
    startLeadWorkflow,
  );
}
