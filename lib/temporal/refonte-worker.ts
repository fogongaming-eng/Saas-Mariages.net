import { Worker, NativeConnection } from '@temporalio/worker';
import path from 'node:path';
import * as activities from './refonte-activities';

async function run() {
  const connection = await NativeConnection.connect({ address: 'localhost:7233' });
  const worker = await Worker.create({
    connection,
    namespace: 'default',
    taskQueue: 'refonte-tasks',
    workflowsPath: path.join(process.cwd(), 'lib/temporal/refonte-workflow.ts'),
    activities
  });
  console.log('Worker refonte actif sur "refonte-tasks"');
  await worker.run();
}
run().catch((e) => { console.error(e); process.exit(1); });