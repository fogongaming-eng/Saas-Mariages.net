import { proxyActivities, sleep, continueAsNew } from '@temporalio/workflow';
import type * as activities from '../autonomous-engine/activities';

const { runUXExplorationActivity } = proxyActivities<typeof activities>({
  startToCloseTimeout: '10 minutes',
  retry: { initialInterval: '30 seconds', backoffCoefficient: 2, maximumInterval: '5 minutes', maximumAttempts: 3 },
});

export interface UXExplorationResult { specId: string | null; score: number; iterations: number; area: string }

/** Declenchement unique : explore une zone UX et genere une spec Obsidian. */
export async function runUXExplorationWorkflow(area: string): Promise<UXExplorationResult> {
  const r = await runUXExplorationActivity(area);
  return { area, specId: r.specId, score: r.score, iterations: r.iterations };
}

/** Boucle continue : explore une zone, attend, puis repart (continueAsNew pour borner l'historique). */
export async function continuousUXImprovementWorkflow(area: string, intervalHours = 24, maxRounds = 100): Promise<void> {
  for (let i = 0; i < maxRounds; i++) {
    try {
      await runUXExplorationActivity(area);
    } catch (err) {
      // On journalise et on continue au tour suivant.
      console.error('Exploration UX en echec:', err instanceof Error ? err.message : err);
    }
    await sleep(`${intervalHours} hours`);
  }
  return continueAsNew<typeof continuousUXImprovementWorkflow>(area, intervalHours, maxRounds);
}
