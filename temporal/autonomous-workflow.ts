import { proxyActivities } from '@temporalio/workflow';
import type * as activities from './autonomous-activities';

const {
  readRoadmapActivity,
  findNextTaskActivity,
  runValidationActivity,
  markTaskDoneActivity,
  appendProgressActivity,
} = proxyActivities<typeof activities>({
  startToCloseTimeout: '10 minutes',
  retry: { maximumAttempts: 2 },
});

export async function autonomousBuilderWorkflow(maxTasks = 20): Promise<{ completed: number }> {
  let completed = 0;
  for (let i = 0; i < maxTasks; i++) {
    const content = await readRoadmapActivity();
    const task = await findNextTaskActivity(content);
    if (!task) break;

    const validation = await runValidationActivity();
    if (!validation.ok) {
      // Leave task unchecked; record failure and stop.
      await appendProgressActivity(`Builder autonome arrêté sur « ${task} » : validation en échec.`);
      break;
    }

    await markTaskDoneActivity(task);
    await appendProgressActivity(`Builder autonome : « ${task} » validée et cochée.`);
    completed += 1;
  }
  return { completed };
}
