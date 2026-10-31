import { Connection, Client } from '@temporalio/client';
import { refonteAppleWorkflow } from './refonte-workflow';

async function run() {
  const mode = (process.argv[2] === 'files' ? 'files' : 'tokens') as 'tokens' | 'files';
  const max = Number(process.argv[3] || 5);
  const client = new Client({ connection: await Connection.connect({ address: 'localhost:7233' }) });
  const handle = await client.workflow.start(refonteAppleWorkflow, {
    taskQueue: 'refonte-tasks',
    workflowId: 'refonte-apple-' + mode + '-' + Date.now(),
    args: [{ mode, max }]
  });
  console.log('ID : ' + handle.workflowId + ' | suivi : http://localhost:8233');
  console.log('\nBILAN :\n' + (await handle.result()).join('\n'));
  process.exit(0);
}
run().catch((e) => { console.error(e); process.exit(1); });