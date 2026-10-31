import { Connection, Client } from '@temporalio/client';
import { overnightAutonomousWorkflow, TaskDefinition } from './overnight-workflow';

const LOTS: Record<string, TaskDefinition[]> = {
  test: [
    { title: 'Refonte design dashboard : demandes client', file: 'components/app/demandes-client.tsx', kind: 'page' }
  ],
  B: [
    { title: 'Refonte design dashboard : demandes client', file: 'components/app/demandes-client.tsx', kind: 'page' },
    { title: 'Refonte design dashboard : liste des emails', file: 'components/app/emails-table.tsx', kind: 'page' },
    { title: 'Refonte design dashboard : agenda', file: 'app/(app)/dashboard/agenda/page.tsx', kind: 'page' },
    { title: 'Refonte design dashboard : rapports', file: 'app/(app)/dashboard/rapports/page.tsx', kind: 'page' },
    { title: 'Refonte design dashboard : tableur', file: 'components/app/fichier-spreadsheet-editor.tsx', kind: 'sheet' }
  ],
  C: [
    { title: 'Refonte design dashboard : editeur de document', file: 'components/app/fichier-document-editor.tsx', kind: 'doc' }
  ]
};

async function run() {
  const lot = process.argv[2] || 'test';
  const tasks = LOTS[lot];
  if (!tasks) throw new Error('Lot inconnu : ' + lot + ' (test, B, C)');
  const connection = await Connection.connect({ address: 'localhost:7233' });
  const client = new Client({ connection });
  console.log('Lot ' + lot + ' : ' + tasks.length + ' tache(s)');
  const handle = await client.workflow.start(overnightAutonomousWorkflow, {
    taskQueue: 'overnight-tasks',
    workflowId: 'refonte-' + lot + '-' + Date.now(),
    args: [tasks]
  });
  console.log('ID : ' + handle.workflowId + ' | suivi : http://localhost:8233');
  const results = await handle.result();
  console.log('\nBILAN :\n' + results.join('\n'));
  process.exit(0);
}

run().catch((e) => { console.error(e); process.exit(1); });