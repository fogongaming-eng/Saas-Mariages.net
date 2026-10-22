import 'server-only';

import { notInArray } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { leads } from '@/lib/db/schema';
import { startLeadWorkflow } from '@/lib/workflows/lead';

/**
 * Au démarrage du worker : chaque demande ouverte reçoit son workflow (déjà existant = conservé).
 * Ainsi les demandes reçues avant Temporal sont suivies elles aussi, sans doublon.
 */
export async function bootstrapLeadWorkflows(): Promise<number> {
  const open = await db.select({ id: leads.id, teamId: leads.teamId }).from(leads).where(notInArray(leads.status, ['gagne', 'perdu']));
  let started = 0;
  for (const lead of open) if (await startLeadWorkflow(lead.teamId, lead.id)) started++;
  return started;
}
