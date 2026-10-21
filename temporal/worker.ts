/**
 * Worker Temporal d'Aumatly : exécute les workflows (temporal/workflows.ts) et leurs activités.
 * Lancé par `npm run demarrer` (ou `npm run worker`), avec le serveur Temporal local.
 */
import { join } from 'node:path';
import { NativeConnection, Worker } from '@temporalio/worker';
import * as activities from './activities';
import { TASK_QUEUE } from './shared';

async function main() {
  const connection = await NativeConnection.connect({ address: process.env.TEMPORAL_ADDRESS || 'localhost:7233' });
  const worker = await Worker.create({
    connection,
    namespace: process.env.TEMPORAL_NAMESPACE || 'default',
    taskQueue: TASK_QUEUE,
    workflowsPath: join(__dirname, 'workflows.ts'),
    activities,
    // Un envoi Mariages.net ne peut pas partir deux fois (verrou en base) ; quelques tâches en parallèle suffisent.
    maxConcurrentActivityTaskExecutions: 4,
  });
  console.log(`Worker Aumatly prêt (file « ${TASK_QUEUE} »).`);
  await worker.run();
}

main().catch((error) => {
  console.error('Worker Temporal :', error instanceof Error ? error.message : error);
  process.exit(1);
});
