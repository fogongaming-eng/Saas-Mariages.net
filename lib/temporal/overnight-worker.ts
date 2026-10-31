import { Worker } from '@temporalio/worker';
import * as activities from './overnight-activities';

async function run() {
  const worker = await Worker.create({
    workflowsPath: require.resolve('./overnight-workflow'),
    activities,
    taskQueue: 'overnight-tasks',
  });

  console.log('🌙 Worker Nocturne Temporal actif sur la file "overnight-tasks"...');
  await worker.run();
}

run().catch((err) => console.error('Erreur Worker :', err));
