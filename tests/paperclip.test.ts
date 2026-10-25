import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importRequest, packageFiles, paperclipSkillsFor } from '../scripts/paperclip-import.mjs';

type Files = Record<string, string>;

/** En-tête YAML simple d'un fichier Markdown : `clé: "valeur"`, `clé: null` et listes `  - "valeur"`. */
function frontmatter(markdown: string): Record<string, string | null | string[]> {
  const head = /^---\n([\s\S]*?)\n---\n/.exec(markdown)?.[1] ?? '';
  const out: Record<string, string | null | string[]> = {};
  let list: string | null = null;
  for (const line of head.split('\n')) {
    const item = /^ {2}- "?([^"]*)"?$/.exec(line);
    if (item && list) { (out[list] as string[]).push(item[1]); continue; }
    const pair = /^([\w-]+):\s*(.*)$/.exec(line);
    if (!pair) continue;
    const [, key, raw] = pair;
    if (raw === '') { out[key] = []; list = key; continue; }
    list = null;
    out[key] = raw === 'null' ? null : raw.replace(/^"|"$/g, '');
  }
  return out;
}

const slugsOf = (files: Files, kind: 'agents' | 'skills') =>
  Object.keys(files).filter((path) => path.startsWith(`${kind}/`)).map((path) => path.split('/')[1]);

test('équipe Paperclip : organigramme cohérent, un seul Décisionnaire à la tête', async () => {
  const files = (await packageFiles()) as Files;
  const agents = slugsOf(files, 'agents');
  const skills = slugsOf(files, 'skills');
  assert.equal(agents.length, 10);
  assert.deepEqual(skills.sort(), ['aumatly-code', 'aumatly-livraison', 'aumatly-produit', 'aumatly-signaux']);
  const roots = [];
  for (const slug of agents) {
    const meta = frontmatter(files[`agents/${slug}/AGENTS.md`]);
    if (meta.reportsTo === null) roots.push(slug);
    else assert.ok(agents.includes(meta.reportsTo as string), `${slug} rend compte à un agent inconnu`);
    for (const skill of meta.skills as string[]) assert.ok(skills.includes(skill), `${slug} : compétence ${skill} absente`);
  }
  assert.deepEqual(roots, ['decisionnaire']);
});

test('équipe Paperclip : chaque tâche a un responsable connu, chaque routine un horaire', async () => {
  const files = (await packageFiles()) as Files;
  const agents = slugsOf(files, 'agents');
  const yaml = files['.paperclip.yaml'];
  const tasks = Object.keys(files).filter((path) => path.endsWith('/TASK.md'));
  assert.equal(tasks.length, 6);
  for (const path of tasks) {
    const meta = frontmatter(files[path]);
    assert.ok(agents.includes(meta.assignee as string), `${path} : responsable inconnu`);
    assert.equal(meta.project, 'produit-aumatly');
    if (meta.recurring === 'true') {
      const slug = path.split('/').at(-2)!;
      assert.match(yaml, new RegExp(`\\n  ${slug}:\\n(?:    .*\\n)*?        cronExpression: "[^"]+"`), `${slug} : routine sans horaire`);
    }
  }
});

test('équipe Paperclip : import prudent (autorisations demandées, aucun réveil seul, routines en pause)', async () => {
  const files = (await packageFiles()) as Files;
  const yaml = files['.paperclip.yaml'];
  const agents = slugsOf(files, 'agents');
  for (const slug of agents) assert.match(yaml, new RegExp(`\\n  ${slug}:\\n`), `${slug} sans réglages Paperclip`);
  assert.equal((yaml.match(/^\s+dangerouslySkipPermissions: false$/gm) ?? []).length, agents.length);
  assert.doesNotMatch(yaml, /dangerouslySkipPermissions: true/);
  assert.doesNotMatch(yaml, /^\s+enabled: true$/m, 'aucun réveil automatique à l’import');
  assert.doesNotMatch(yaml, /agents:create|skills:create|canCreateAgents/, 'aucun agent ne recrute seul');
  assert.match(yaml, /requireBoardApprovalForNewAgents: true/);
  const request = importRequest(files);
  assert.equal(request.pauseAutomations, true);
  assert.equal(request.target.mode, 'new_company');
  assert.equal(request.source.expectedFileCount, Object.keys(files).length);
  assert.ok(paperclipSkillsFor('decisionnaire').includes('paperclipai/paperclip/paperclip-board'));
  assert.deepEqual(paperclipSkillsFor('dev-web'), ['paperclipai/paperclip/paperclip', 'paperclipai/paperclip/para-memory-files']);
});
