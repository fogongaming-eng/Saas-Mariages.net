import { Connection, Client } from '@temporalio/client';
import { overnightAutonomousWorkflow } from './overnight-workflow';

async function run() {
  const connection = await Connection.connect({ address: 'localhost:7233' });
  const client = new Client({ connection });
  const handle = await client.workflow.start(overnightAutonomousWorkflow, {
    taskQueue: 'overnight-tasks',
    workflowId: 'test-doc-' + Date.now(),
    args: [[{
      title: 'Doc Editor : colonne centrée, barre d outils slim, statut de sauvegarde',
      file: 'components/app/fichier-document-editor.tsx',
      kind: 'doc'
    }]],
  });
  console.log('Workflow lancé :', handle.workflowId);
  console.log(await handle.result());
}
run().catch(console.error);
