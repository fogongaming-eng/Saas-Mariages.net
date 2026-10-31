/**
 * Paquet de l'équipe d'agents (paperclip/aumatly) : complet, cohérent, prudent à l'import, et branché sur la version
 * réelle du produit (plan-de-controle) avec les règles du dépôt.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { importRequest, packageFiles, packageRef, paperclipSkillsFor } from '../scripts/paperclip-import.mjs';

/** Clés d'un bloc YAML de premier niveau (`agents:`, `routines:`…), deux espaces de retrait. */
function blockKeys(yaml: string, block: string): string[] {
  const start = yaml.indexOf(`\n${block}:\n`);
  assert.ok(start >= 0, `bloc ${block} présent`);
  const rest = yaml.slice(start + block.length + 3);
  const end = rest.search(/\n[a-z]/);
  return [...(end >= 0 ? rest.slice(0, end) : rest).matchAll(/^ {2}([a-z0-9-]+):\s*$/gm)].map((match) => match[1]!);
}

const frontMatter = (text: string) => {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(text);
  assert.ok(match, 'en-tête YAML présent');
  return match[1]!;
};

test('chaque agent déclaré a ses consignes, un responsable connu et des compétences du paquet', async () => {
  const files = await packageFiles();
  const yaml = files['.paperclip.yaml']!;
  const agents = blockKeys(yaml, 'agents');
  assert.ok(agents.includes('decisionnaire'), 'le Décisionnaire est là');
  assert.equal(agents.length, 10);
  const skills = new Set(Object.keys(files).filter((name) => name.endsWith('/SKILL.md')).map((name) => name.split('/')[1]));
  for (const slug of agents) {
    const doc = files[`agents/${slug}/AGENTS.md`];
    assert.ok(doc, `agents/${slug}/AGENTS.md existe`);
    const head = frontMatter(doc);
    const boss = /reportsTo:\s*(null|"([^"]+)")/.exec(head);
    assert.ok(boss, `${slug} : responsable déclaré`);
    if (boss[2]) assert.ok(agents.includes(boss[2]), `${slug} rend compte à un agent qui existe (${boss[2]})`);
    else assert.equal(slug, 'decisionnaire', 'seul le Décisionnaire ne rend compte qu’au fondateur');
    for (const skill of [...head.matchAll(/^\s+- "([^"]+)"/gm)].map((match) => match[1]!)) {
      assert.ok(skills.has(skill), `${slug} : compétence ${skill} fournie par le paquet`);
    }
    assert.ok(paperclipSkillsFor(slug).length >= 2);
  }
});

test('import prudent : agents en pause, autorisations demandées, aucune embauche sans accord', async () => {
  const yaml = (await packageFiles())['.paperclip.yaml']!;
  assert.match(yaml, /requireBoardApprovalForNewAgents: true/);
  assert.equal((yaml.match(/^\s+dangerouslySkipPermissions: true$/gm) ?? []).length, 0);
  assert.equal((yaml.match(/^\s+dangerouslySkipPermissions: false$/gm) ?? []).length, 10);
  assert.equal((yaml.match(/heartbeat:\n\s+enabled: true/g) ?? []).length, 0, 'aucun réveil automatique à l’import');
  assert.match(yaml, /status: "backlog"/, 'la première tâche attend le fondateur');
  const models = [...yaml.matchAll(/model: "([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual([...new Set(models)].sort(), ['claude-opus-5-5', 'claude-sonnet-5-5']);
  const body = importRequest(await packageFiles());
  assert.equal(body.pauseAutomations, true);
  assert.equal(body.target.mode, 'new_company');
  assert.equal(body.source.expectedFileCount, Object.keys(body.source.files).length);
});

test('les agents travaillent sur la version réelle, avec ses règles', async () => {
  const files = await packageFiles();
  assert.equal(packageRef(files), 'plan-de-controle');
  assert.match(files['.paperclip.yaml']!, /defaultRef: "plan-de-controle"/);
  const all = Object.values(files).join('\n');
  assert.match(files['COMPANY.md']!, /CONSTITUTION\.md/);
  assert.match(files['COMPANY.md']!, /CLAUDE\.md/);
  assert.doesNotMatch(all, /envoi depuis l'adresse du prestataire|réponses envoyées depuis l'adresse/i, 'aucun envoi depuis la boîte Gmail du prestataire');
  assert.doesNotMatch(all, /appel simulé/i, 'aucune simulation demandée');
  assert.doesNotMatch(all, /lib\/google\/gmail-sync\.ts|docs\/MISE-EN-PRODUCTION\.md|tests\/marque\.test\.ts/, 'aucun fichier qui n’existe pas ici');
  // Chaque routine de la société correspond à une tâche récurrente du projet.
  const routines = blockKeys(files['.paperclip.yaml']!, 'routines');
  assert.equal(routines.length, 5);
  for (const routine of routines) {
    const task = files[`projects/produit-aumatly/tasks/${routine}/TASK.md`];
    assert.ok(task, `tâche ${routine} présente`);
    assert.match(frontMatter(task), /recurring: true/);
  }
});
