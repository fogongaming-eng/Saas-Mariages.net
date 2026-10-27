import { buildUXGraph } from './graph';
import { readNote, vaultPath } from './obsidian';

export async function runUXExplorationActivity(area: string): Promise<{ specId: string | null; score: number; iterations: number }> {
  const principles = readNote(vaultPath('Aumatly-Brain', '00_Vision', 'UX_Principles.md')).body;
  const graph = buildUXGraph();
  const result = await graph.invoke({ area, uxPrinciples: principles, maxIterations: 3 });
  return { specId: result.spec?.id ?? null, score: result.score, iterations: result.iterations };
}
