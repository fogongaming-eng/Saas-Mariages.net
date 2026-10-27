import { Worker, NativeConnection } from '@temporalio/worker';
import * as activities from './activities';

async function main() {
  const connection = await NativeConnection.connect({ address: 'localhost:7233' });
  const worker = await Worker.create({
    connection,
    taskQueue: 'cline',
    workflowsPath: require.resolve('./workflows'),
    activities,
    // Laisse 1 min aux activities pour s'arrêter proprement (taskkill de l'arbre Cline/build) au Ctrl+C.
    shutdownGraceTime: '1m',
  });
  await worker.run();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
