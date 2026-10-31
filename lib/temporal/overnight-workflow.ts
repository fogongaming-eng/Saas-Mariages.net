import { proxyActivities } from '@temporalio/workflow';
import type * as acts from './overnight-activities';

const {
  consultOpenUIDesign,
  generateCodeWithQwen,
  runBuildCheck,
  commitSuccess,
  rollbackFile,
  backupFileContent
} = proxyActivities<typeof acts>({
  startToCloseTimeout: '15 minutes',
  heartbeatTimeout: '1 minute',
  retry: { maximumAttempts: 1 } // L'auto-réparation est orchestrée par la boucle du workflow
});

export interface TaskDefinition {
  title: string;
  file: string;
  kind: 'doc' | 'sheet' | 'explorer';
}

export async function overnightAutonomousWorkflow(tasks: TaskDefinition[]): Promise<string[]> {
  const results: string[] = [];

  for (const task of tasks) {
    const backup = await backupFileContent(task.file);
    const designSpec = await consultOpenUIDesign(task.kind);

    let success = false;
    let lastError = '';

    // Boucle d'auto-réparation : jusqu'à 3 itérations par composant
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        await generateCodeWithQwen(task.file, designSpec, lastError, task.title);
        const build = await runBuildCheck();

        if (build.ok) {
          const commitHash = await commitSuccess(task.file, `${task.title} (Validé par Temporal)`);
          results.push(`✅ ${task.title} : Succès au commit ${commitHash}`);
          success = true;
          break;
        } else {
          lastError = build.log;
        }
      } catch (err: any) {
        lastError = err?.message || 'Erreur inconnue';
      }
    }

    if (!success) {
      await rollbackFile(task.file, backup);
      results.push(`⚠️ ${task.title} : Restauré (build non passant après 3 tentatives)`);
    }
  }

  return results;
}
