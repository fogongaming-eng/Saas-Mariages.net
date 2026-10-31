import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import {
  readRoadmapActivity,
  findNextTaskActivity,
  runValidationActivity,
  markTaskDoneActivity,
  appendProgressActivity,
} from '@/temporal/autonomous-activities';

type Validation = { ok: boolean; output: string };

const State = Annotation.Root({
  roadmap: Annotation<string>({ reducer: (_old, value) => value, default: () => '' }),
  task: Annotation<string | null>({ reducer: (_old, value) => value, default: () => null }),
  validation: Annotation<Validation | null>({ reducer: (_old, value) => value, default: () => null }),
  completed: Annotation<number>({ reducer: (_old, value) => value, default: () => 0 }),
  done: Annotation<boolean>({ reducer: (_old, value) => value, default: () => false }),
});

export async function runAutonomousBuilder(maxTasks = 20): Promise<{ completed: number }> {
  const graph = new StateGraph(State)
    .addNode('loadRoadmap', async () => ({ roadmap: await readRoadmapActivity(), task: null, validation: null }))
    .addNode('findTask', async (state) => ({ task: await findNextTaskActivity(state.roadmap) }))
    .addNode('validate', async () => ({ validation: await runValidationActivity() }))
    .addNode('markDone', async (state) => {
      if (state.task) {
        await markTaskDoneActivity(state.task);
        await appendProgressActivity(`Builder autonome : « ${state.task} » validée et cochée.`);
      }
      return { completed: state.completed + 1 };
    })
    .addNode('finish', async () => ({ done: true }))
    .addEdge(START, 'loadRoadmap')
    .addEdge('loadRoadmap', 'findTask')
    .addConditionalEdges('findTask', (state) => (state.task ? 'validate' : 'finish'), { validate: 'validate', finish: 'finish' })
    .addConditionalEdges('validate', (state) => (state.validation?.ok ? 'markDone' : 'finish'), { markDone: 'markDone', finish: 'finish' })
    .addEdge('markDone', 'loadRoadmap')
    .addEdge('finish', END)
    .compile();

  const result = await graph.invoke({ completed: 0 });
  return { completed: result.completed };
}
