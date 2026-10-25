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
  return refreshMailboxes(teamId, [destinationId], runLater);
}

/**
 * Passage immédiat du tri pour ces boîtes (bouton « Actualiser », ou boîte qui vient d'être connectée) : même tri que
 * l'automatique. Avec Temporal, le workflow de chaque boîte est réveillé (ou démarré) ; sans Temporal, un passage
 * direct trie les boîtes de l'équipe en tâche de fond.
 */
export async function refreshMailboxes(teamId: number, destinationIds: number[], runLater: (task: () => Promise<unknown>) => void) {
  const client = await temporalClient();
  if (client) {
    try {
      for (const destinationId of destinationIds) {
        await client.workflow.signalWithStart('mailboxWorkflow', {
          taskQueue: TASK_QUEUE, workflowId: mailboxWorkflowId(destinationId), args: [teamId, destinationId],
          signal: 'synchroniserMaintenant', signalArgs: [],
        });
      }
      return 'temporal' as const;
    } catch (error) {
      console.error('Temporal : démarrage du tri impossible, repli direct', error instanceof Error ? error.message : error);
      if (temporalIsRequired()) throw error;
    }
  }
  runLater(() => syncAllMailboxes(teamId));
  return 'direct' as const;
}
