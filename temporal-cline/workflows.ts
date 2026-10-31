import { proxyActivities, ApplicationFailure } from '@temporalio/workflow';
import type * as acts from './activities';

const { prepareBranch, runCline, runBuild, commitResult } = proxyActivities<typeof acts>({
  startToCloseTimeout: '30 minutes',
  heartbeatTimeout: '2 minutes',
  // 2 tentatives max côté Temporal (pannes d'infra). La boucle ci-dessous gère les vrais échecs de build.
  retry: { maximumAttempts: 2, initialInterval: '30s', backoffCoefficient: 2 },
});

export async function agendaFixWorkflow(input: { repoPath: string; promptFile: string }) {
  const checkpoint = await prepareBranch(input.repoPath);
  let lastError = '';

  for (let attempt = 1; attempt <= 3; attempt++) {
    await runCline(input.repoPath, input.promptFile, checkpoint, lastError);
    const build = await runBuild(input.repoPath);
    if (build.ok) {
      const commit = await commitResult(input.repoPath);
      return { status: 'ok', attempt, commit };
    }
    lastError = build.log.slice(-4000);
  }
  throw ApplicationFailure.nonRetryable('Build en échec après 3 tentatives Cline');
}
