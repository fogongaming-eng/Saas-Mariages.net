import { Connection, Client } from '@temporalio/client';
import { continuousDesignEvolutionWorkflow } from './workflows';

async function run() {
  const connection = await Connection.connect({ address: 'localhost:7233' });
  const client = new Client({ connection });

  console.log('🧭 Lancement de la VRAIE boucle d\'audit et de design...');
  const handle = await client.workflow.start(continuousDesignEvolutionWorkflow, {
    taskQueue: 'dev-tasks',
    workflowId: `real-design-evolution-${Date.now()}`,
    args: [
      [
        "app/(app)/dashboard/agenda/page.tsx",
        "app/(app)/dashboard/rapports/page.tsx"
      ]
    ],
  });

  console.log(`✨ Workflow démarré avec ID : ${handle.workflowId}`);
  const result = await handle.result();
  console.log(`\n🏁 Bilan réel :\n${result}`);
}

run().catch((err) => console.error(err));
