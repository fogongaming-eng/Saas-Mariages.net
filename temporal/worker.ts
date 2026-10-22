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
  // Demandes ouvertes reçues avant Temporal : chacune reçoit son workflow (aucun doublon).
  const { bootstrapLeadWorkflows } = await import('@/lib/leads/bootstrap');
  bootstrapLeadWorkflows().then((n) => console.log(`${n} demande(s) suivie(s) par Temporal.`)).catch((e) => console.error('Reprise des demandes :', e instanceof Error ? e.message : e));
  await running;
}

main().catch((error) => {
  console.error('Worker Temporal :', error instanceof Error ? error.message : error);
  process.exit(1);
});
