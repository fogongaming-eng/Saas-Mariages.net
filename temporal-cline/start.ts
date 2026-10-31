import { Client, Connection } from '@temporalio/client';
import { resolve } from 'node:path';

async function main() {
  const address = process.env.TEMPORAL_ADDRESS ?? 'localhost:7233';
  const client = new Client({ connection: await Connection.connect({ address }) });
  const workflowId = `agenda-fix-${Date.now()}`;

  await client.workflow.start('agendaFixWorkflow', {
    taskQueue: 'cline',
    workflowId,
    // repoPath = dossier courant : lance toujours la commande depuis la racine du projet.
    args: [{ repoPath: process.cwd(), promptFile: resolve(process.env.CLINE_PROMPT_FILE ?? 'temporal-cline/prompts/agenda-fix.md') }],
  });

  console.log(`Workflow lancé : http://localhost:8233/namespaces/default/workflows/${workflowId}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
