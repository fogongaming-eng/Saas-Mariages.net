import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import { readNote, vaultPath, writeNote } from './obsidian';
import type { ClineSpec, EngineState, UXScore } from './types';
import { askLLM } from './llm';
import path from 'node:path';

export type LLMFn = (prompt: string) => Promise<string | null>;

const State = Annotation.Root({
  area: Annotation<string>(),
  uxPrinciples: Annotation<string>({ reducer: (_o, v) => v, default: () => '' }),
  designSystem: Annotation<string>({ reducer: (_o, v) => v, default: () => '' }),
  repoStructure: Annotation<string>({ reducer: (_o, v) => v, default: () => '' }),
  friction: Annotation<string>({ reducer: (_o, v) => v, default: () => '' }),
  proposal: Annotation<string>({ reducer: (_o, v) => v, default: () => '' }),
  critique: Annotation<string>({ reducer: (_o, v) => v, default: () => '' }),
  score: Annotation<number>({ reducer: (_o, v) => v, default: () => 0 }),
  refined: Annotation<boolean>({ reducer: (_o, v) => v, default: () => false }),
  iterations: Annotation<number>({ reducer: (_o, v) => v, default: () => 0 }),
  maxIterations: Annotation<number>({ reducer: (_o, v) => v, default: () => 3 }),
  spec: Annotation<ClineSpec | null>({ reducer: (_o, v) => v, default: () => null }),
  done: Annotation<boolean>({ reducer: (_o, v) => v, default: () => false }),
  log: Annotation<string[]>({ reducer: (o, v) => [...o, ...v], default: () => [] }),
});

type S = typeof State.State;

function scoreFromText(text: string): number {
  const lower = text.toLowerCase();
  let s = 7;
  if (lower.includes('clic')) s += 0.5;
  if (lower.includes('feedback')) s += 0.5;
  if (lower.includes('skeleton') || lower.includes('toast')) s += 0.5;
  if (lower.includes('modal') || lower.includes('popup')) s -= 1;
  if (lower.includes('formulaire') && lower.includes('etape')) s += 0.5;
  if (text.length > 1200) s -= 0.5;
  return Math.max(0, Math.min(10, Math.round(s * 10) / 10));
}

function slugify(area: string): string {
  return area.toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'composant';
}

export function buildUXGraph(llm: LLMFn = askLLM) {
  const analyze = async (state: S) => {
    const principles = state.uxPrinciples || readNote(vaultPath('Aumatly-Brain', '00_Vision', 'UX_Principles.md')).body;
    let designSystem = state.designSystem;
    let repoStructure = state.repoStructure;
    try { if (!designSystem) designSystem = readNote(vaultPath('Aumatly-Brain', '01_Architecture', 'Design_System.md')).body; } catch { designSystem = ''; }
    try { if (!repoStructure) repoStructure = readNote(vaultPath('Aumatly-Brain', '01_Architecture', 'Repository_Structure.md')).body; } catch { repoStructure = ''; }
    const prompt = `Tu es un auditeur UX expert. Analyse la friction UX de la zone "${state.area}" d'Aumatly (SaaS mariage). Principes UX:\n${principles.slice(0, 1200)}\n\nDecris en 3-5 phrases la friction principale rencontree par un prestataire (photographe/traiteur/wedding planner) dans cette zone. Sois concret et oriente temps perdu.`;
    const out = await llm(prompt);
    const friction = out && out.trim() ? out.trim() : `Friction detectee dans ${state.area} : trop d'etapes et manque de feedback immediat.`;
    return { uxPrinciples: principles, designSystem, repoStructure, friction, log: [`analyze_ux_friction: ${friction.slice(0, 80)}`] };
  };

  const propose = async (state: S) => {
    const prompt = `Tu es un architecte fonctionnel UX + UI (Dark Tactile Chromatic).
Zone: "${state.area}".
Friction: ${state.friction}
Principes UX: ${state.uxPrinciples.slice(0, 900)}
Design System (extraits): ${state.designSystem.slice(0, 1500)}
Repository Structure (extraits): ${state.repoStructure.slice(0, 1200)}

Propose UNE amelioration concrete. Contraintes strictes:
- Respecter la hierarchie de matiere L0-L4 et preciser les niveaux utilises.
- Specifier le chemin exact dans l'architecture App Router (ex: components/ui/<nom>.tsx ou app/(app)/.../page.tsx) selon Repository_Structure.md.
- Indiquer elevation E0-E3, blur si applicable, accent chromatique si applicable, etats (hover/focus/press/disabled).
- Eviter modals et formulaires longs; feedback immediat.
Decris la solution en 6-10 phrases, avec clics avant/apres.`;
    const out = await llm(prompt);
    const proposal = out && out.trim() ? out.trim() : `Amelioration proposee pour ${state.area} : reduire les etapes, ajouter un toast de confirmation et un skeleton.`;
    return { proposal, log: [`propose_enhancement: ${proposal.slice(0, 80)}`] };
  };

  const critique = async (state: S) => {
    const prompt = `Tu es un critique UX + UI strict (Devil's Advocate). Evalue cette proposition.
Proposition: ${state.proposal}
Design System (extraits): ${state.designSystem.slice(0, 1000)}
Repository Structure (extraits): ${state.repoStructure.slice(0, 800)}

REGLE STRICTE: tout composant propose doit (a) respecter la hierarchie de matiere L0-L4, (b) specifier le chemin exact dans l'architecture App Router. Si l'un manque, penalise fortement (score <= 5).
Donne un score /10 (simplicite UX + conformite design system) et une critique en 4 phrases. Format: "SCORE: X/10\nCRITIQUE: ...".`;
    const out = await llm(prompt);
    let score = scoreFromText(state.proposal + ' ' + (out || ''));
    const m = (out || '').match(/SCORE:\s*(\d+(?:\.\d+)?)/i);
    if (m) score = Math.max(0, Math.min(10, Number(m[1])));
    // Penalite heuristique si la proposition ne mentionne pas L0-L4 ni un chemin app/components
    const lower = (state.proposal + ' ' + (out || '')).toLowerCase();
    const hasLevel = /l[0-4]/.test(lower);
    const hasPath = /(components\/|app\/|components\\|app\\)/.test(lower);
    if (!hasLevel || !hasPath) score = Math.min(score, 5);
    const critiqueText = out && out.trim() ? out.trim() : `Critique: proposition acceptable, score ${score}/10.`;
    const refined = score >= 8;
    return { critique: critiqueText, score, refined, iterations: state.iterations + 1, log: [`critique_and_refine: score=${score} iter=${state.iterations + 1} hasLevel=${hasLevel} hasPath=${hasPath}`] };
  };

  const writeSpec = async (state: S) => {
    const id = `spec-${Date.now()}`;
    const slug = slugify(state.area);
    const compPath = `components/ui/${slug}.tsx`;
    const testPath = `tests/${slug}.test.tsx`;
    const spec: ClineSpec = {
      id,
      title: `Amelioration UX — ${state.area}`,
      area: state.area,
      problem: state.friction,
      solution: state.proposal,
      files: [compPath, testPath],
      tests: [testPath],
      uxScore: state.score,
      createdAt: new Date().toISOString(),
    };
    const dir = vaultPath('Aumatly-Brain', '03_Specs_Ready_For_Cline');
    const filePath = path.join(dir, `${id}.md`);
    const body = `# ${spec.title}\n\n## Probleme\n${spec.problem}\n\n## Solution proposee\n${spec.solution}\n\n## Score UX\n${spec.uxScore}/10\n\n## Chemin App Router (cible)\n- ${compPath}\n- ${testPath}\n\n## Contrat de composant (Dark Tactile Chromatic)\n- Hierarchie de matiere: L0-L4 (preciser dans la solution)\n- Elevation: E0-E3\n- Flou: backdrop 8-16px si flottant\n- Accent chromatique: un seul, integre au materiau\n- Etats: default, hover, focus-visible, pressed, disabled, loading\n- Clavier + reduced-motion respectes\n\n## Fichiers a toucher\n${spec.files.map((f) => '- ' + f).join('\n')}\n\n## Tests attendus\n${spec.tests.map((t) => '- ' + t).join('\n')}\n\n## Critique\n${state.critique}\n`;
    writeNote(filePath, { title: spec.title, area: spec.area, uxScore: spec.uxScore, status: 'ready' }, body);
    return { spec, done: true, log: [`write_cline_spec: ${filePath}`] };
  };

  const graph = new StateGraph(State)
    .addNode('analyze_ux_friction', analyze)
    .addNode('propose_enhancement', propose)
    .addNode('critique_and_refine', critique)
    .addNode('write_cline_spec', writeSpec)
    .addEdge(START, 'analyze_ux_friction')
    .addEdge('analyze_ux_friction', 'propose_enhancement')
    .addEdge('propose_enhancement', 'critique_and_refine')
    .addConditionalEdges('critique_and_refine', (s: S) => {
      if (s.score < 8 && s.iterations < s.maxIterations) return 'refine';
      return 'write';
    }, { refine: 'propose_enhancement', write: 'write_cline_spec' })
    .addEdge('write_cline_spec', END)
    .compile();

  return graph;
}
