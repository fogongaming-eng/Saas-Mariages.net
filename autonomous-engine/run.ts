import { buildUXGraph } from './graph';
import { readNote, vaultPath } from './obsidian';

async function main() {
  const area = process.argv[2] || 'page de connexion';
  const principles = readNote(vaultPath('Aumatly-Brain', '00_Vision', 'UX_Principles.md')).body;
  const graph = buildUXGraph();
  const result = await graph.invoke({ area, uxPrinciples: principles, maxIterations: 2 });
  console.log('=== RESULT ===');
  console.log('area:', result.area);
  console.log('score:', result.score);
  console.log('iterations:', result.iterations);
  console.log('done:', result.done);
  console.log('spec:', result.spec?.id);
  console.log('log:', result.log);
}

main().catch((e) => { console.error(e); process.exit(1); });
