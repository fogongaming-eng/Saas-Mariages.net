import { Client, Connection } from '@temporalio/client';
import { resolve } from 'node:path';

async function main() {
  const client = new Client({ connection: await Connection.connect({ address: 'localhost:7233' }) });
  const workflowId = `agenda-fix-${Date.now()}`;
  await client.workflow.start('agendaFixWorkflow', {
    taskQueue: 'cline',
    workflowId,
    args: [{ repoPath: process.cwd(), promptFile: resolve('temporal/prompts/agenda-fix.md') }],
  });
  console.log(`Workflow lancé : http://localhost:8233/namespaces/default/workflows/${workflowId}`);
}
main().catch((e) => { console.error(e); process.exit(1); });