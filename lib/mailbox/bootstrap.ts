import 'server-only';

import { db } from '@/lib/db/drizzle';
import { teams } from '@/lib/db/schema';
import { temporalClient } from '@/lib/workflows/client';
import { TASK_QUEUE, mailboxWorkflowId } from '@/temporal/shared';
import { gmailDestinations } from './sync';

/** Reprend au démarrage les workflows des boîtes Gmail déjà autorisées, avec un chargement isolé par équipe. */
export async function bootstrapMailboxWorkflows(): Promise<number> {
  const client = await temporalClient();
  if (!client) throw new Error('Temporal indisponible : impossible de reprendre les workflows Gmail.');

  const teamRows = await db.select({ id: teams.id }).from(teams);
  let ensured = 0;
  for (const { id: teamId } of teamRows) {
    const destinations = await gmailDestinations(db as never, teamId);
    for (const destination of destinations) {
      await client.workflow.start('mailboxWorkflow', {
        taskQueue: TASK_QUEUE,
        workflowId: mailboxWorkflowId(destination.id),
        args: [teamId, destination.id],
        workflowIdConflictPolicy: 'USE_EXISTING',
      });
      ensured++;
    }
  }
  return ensured;
}
