/**
 * Worker Temporal d'Aumatly : exécute les workflows (temporal/workflows.ts) et leurs activités.
 * Lancé par `npm run demarrer` (ou `npm run worker`), avec le serveur Temporal local.
 */
import { join } from 'node:path';
import { NativeConnection, Worker } from '@temporalio/worker';
import * as activities from './activities';
import { TASK_QUEUE } from './shared';
import { temporalConnectionOptions, temporalNamespace } from './connection';

async function main() {
  const connection = await NativeConnection.connect(temporalConnectionOptions());
  const worker = await Worker.create({
    connection,
    namespace: temporalNamespace(),
    taskQueue: TASK_QUEUE,
    workflowsPath: join(__dirname, 'workflows.ts'),
    activities,
    // Un envoi Mariages.net ne peut pas partir deux fois (verrou en base) ; quelques tâches en parallèle suffisent.
    maxConcurrentActivityTaskExecutions: 4,
  });
  console.log(`Worker Aumatly prêt (file « ${TASK_QUEUE} »).`);
  const running = worker.run();
  // Reprend les workflows en base avant Temporal, sans créer de doublons.
  const [{ bootstrapLeadWorkflows }, { bootstrapMailboxWorkflows }] = await Promise.all([
    import('@/lib/leads/bootstrap'),
    import('@/lib/mailbox/bootstrap'),
  ]);
  Promise.all([bootstrapLeadWorkflows(), bootstrapMailboxWorkflows()])
    .then(([leads, mailboxes]) => {
      console.log(`${leads} demande(s) et ${mailboxes} boîte(s) Gmail suivie(s) par Temporal.`);
    })
    .catch((error) => console.error('Reprise des workflows :', error instanceof Error ? error.message : error));
  await running;
}

main().catch((error) => {
  console.error('Worker Temporal :', error instanceof Error ? error.message : error);
  process.exit(1);
});
