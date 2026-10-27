import 'server-only';

import { temporalClient } from '@/lib/workflows/client';
import { TASK_QUEUE, mailboxWorkflowId } from '@/temporal/shared';
import { temporalIsRequired } from '@/temporal/connection';
import { syncAllMailboxes } from './run';

/**
 * Dès que Gmail est connecté : tri immédiat, puis toutes les 2 minutes.
 * Avec Temporal : un workflow durable par boîte (un seul, même si on clique deux fois). Sans : tri tout de suite,
 * puis la tâche de fond de `npm run demarrer` (ou le planificateur en ligne) appelle /api/cron/boite.
 */
export async function startMailboxSorting(teamId: number, destinationId: number, runLater: (task: () => Promise<unknown>) => void) {
  const client = await temporalClient();
  if (client) {
    try {
      await client.workflow.signalWithStart('mailboxWorkflow', {
        taskQueue: TASK_QUEUE, workflowId: mailboxWorkflowId(destinationId), args: [teamId, destinationId],
        signal: 'synchroniserMaintenant', signalArgs: [],
      });
      return 'temporal' as const;
    } catch (error) {
      console.error('Temporal : démarrage du tri impossible, repli direct', error instanceof Error ? error.message : error);
      if (temporalIsRequired()) throw error;
    }
  }
  runLater(() => syncAllMailboxes(teamId));
  return 'direct' as const;
}
