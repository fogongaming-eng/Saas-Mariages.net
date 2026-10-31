import { Client, Connection } from '@temporalio/client';
import { TASK_QUEUE } from '../temporal/shared';
import { temporalConnectionOptions, temporalNamespace } from '../temporal/connection';

async function main() {
  const mode = process.argv[2] || 'once';
  const area = process.argv[3] || 'page de connexion';
  const interval = Number(process.argv[4] || '24');
  const connection = await Connection.connect(temporalConnectionOptions());
  const client = new Client({ connection, namespace: temporalNamespace() });
  if (mode === 'continuous') {
    const handle = await client.workflow.start('continuousUXImprovementWorkflow', {
      taskQueue: TASK_QUEUE,
      workflowId: `ux-continuous-${area.replace(/\s+/g, '-')}`,
      args: [area, interval],
    });
    console.log('Workflow continu demarre:', handle.workflowId);
  } else {
    const handle = await client.workflow.start('runUXExplorationWorkflow', {
      taskQueue: TASK_QUEUE,
      workflowId: `ux-explore-${Date.now()}`,
      args: [area],
    });
    const result = await handle.result();
    console.log('Resultat:', JSON.stringify(result, null, 2));
  }
  await connection.close();
}

main().catch((e) => { console.error(e); process.exit(1); });
