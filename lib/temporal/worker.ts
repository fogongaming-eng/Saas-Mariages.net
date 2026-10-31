import { Worker } from '@temporalio/worker';
import * as activities from './activities';

async function run() {
  const worker = await Worker.create({
    workflowsPath: require.resolve('./workflows'),
    activities,
    taskQueue: 'dev-tasks',
  });

  console.log('👷 Worker Temporal connecté et prêt à recevoir des tâches !');
  await worker.run();
}

run().catch((err) => console.error(err));
