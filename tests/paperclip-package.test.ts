/**
 * Paquet de l'équipe d'agents (paperclip/aumatly) : complet, cohérent, prudent à l'import, et branché sur la version
 * réelle du produit (plan-de-controle) avec les règles du dépôt.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { agentsDuPaquet, importRequest, packageFiles, packageRef, paperclipSkillsFor, versionPaquet } from '../scripts/paperclip-import.mjs';
import { PROTOCOLE_PAPERCLIP } from '../scripts/agents/protocole.mjs';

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
  assert.ok(agents.length >= 20 && agents.length <= 50, `une vraie équipe, 50 agents au plus (${agents.length})`);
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
    assert.match(head, /- "aumatly-collaboration"/, `${slug} : règles communes de collaboration`);
    assert.match(doc, /# Avec qui tu travailles/, `${slug} : sait à qui confier et à qui rendre compte`);
    assert.ok(paperclipSkillsFor(slug).length >= 2);
  }
});

test('équipe ouverte : aucun agent sur Claude, tous passent par le routeur de modèles d’Aumatly', async () => {
  const files = await packageFiles();
  const yaml = files['.paperclip.yaml']!;
  const agents = blockKeys(yaml, 'agents');
  assert.doesNotMatch(yaml, /type: "claude_local"/, 'aucun agent ne dépend de l’abonnement Claude');
  assert.equal((yaml.match(/type: "opencode_local"/g) ?? []).length, agents.length);
  const models = [...yaml.matchAll(/^\s+model: "([^"]+)"/gm)].map((match) => match[1]);
  assert.equal(models.length, agents.length);
  assert.deepEqual([...new Set(models)].sort(), ['aumatly/cerveau', 'aumatly/code', 'aumatly/rapide']);
  const providers = [...yaml.matchAll(/PAPERCLIP_OPENCODE_PROVIDERS: (".*")$/gm)].map((match) => JSON.parse(JSON.parse(match[1]!)));
  assert.equal(providers.length, agents.length);
  for (const provider of providers) {
    assert.equal(provider.aumatly.options.baseURL, 'http://127.0.0.1:4141/v1', 'le routeur local, jamais un service payant');
    assert.deepEqual(Object.keys(provider.aumatly.models).sort(), ['cerveau', 'code', 'rapide']);
  }
  assert.equal((yaml.match(/OPENCODE_ALLOW_ALL_MODELS: "true"/g) ?? []).length, agents.length);
});

test('équipe autonome : réveils actifs, recrutement par le Décisionnaire, première tâche prête', async () => {
  const files = await packageFiles();
  const yaml = files['.paperclip.yaml']!;
  assert.match(yaml, /requireBoardApprovalForNewAgents: false/, 'le Décisionnaire recrute sans attendre le fondateur');
  const ceo = yaml.slice(yaml.indexOf('\n  decisionnaire:'), yaml.indexOf('\n  directrice-technique:'));
  assert.match(ceo, /permissionKey: "agents:create"/);
  assert.match(ceo, /heartbeat:\n\s+enabled: true/);
  assert.ok((yaml.match(/heartbeat:\n\s+enabled: true/g) ?? []).length >= 5, 'les responsables se réveillent seuls');
  assert.match(yaml, /status: "todo"/, 'la première tâche démarre sans attendre');
  assert.match(files['agents/decisionnaire/AGENTS.md']!, /50 agents/);
  const body = importRequest(files);
  assert.equal(body.pauseAutomations, false, 'les routines tournent dès l’import');
  assert.equal(body.target.mode, 'new_company');
  assert.equal(body.source.expectedFileCount, Object.keys(body.source.files).length);
});

test('collaboration : se confier des tâches, partager ce qu’on sait, ne solliciter le fondateur qu’à bon escient', async () => {
  const files = await packageFiles();
  const skill = files['skills/aumatly-collaboration/SKILL.md']!;
  assert.ok(skill, 'compétence commune présente');
  for (const rule of [/sous-tâche/i, /passage de relais/i, /mention/i, /docs\/equipe/, /en revue|in_review/i, /bloqu/i, /nouvelle fonctionnalité/i, /constitution/i]) {
    assert.match(skill, rule);
  }
  // La version de Paperclip utilisée ne réveille pas un agent sur son propre commentaire (garde dans
  // equipe-lancement.test.ts) : aucune consigne ne doit freiner les comptes rendus des agents pour cette raison.
  assert.doesNotMatch(skill, /te réveille toi-même/);
  // 15 nov. 2026 : après deux séances en échec, le Décisionnaire a réclamé des clés d'API et proposé une feuille de route
  // « hypothétique ». La consigne le lui interdit désormais.
  assert.match(skill, /ne demande jamais de clé d'API/);
  assert.match(skill, /adapter_failed/);
  assert.match(skill, /hypothétique/);
  const { readFile } = await import('node:fs/promises');
  for (const name of ['MEMOIRE.md', 'DECISIONS.md', 'CARTE-DU-CODE.md']) {
    assert.ok((await readFile(`docs/equipe/${name}`, 'utf8')).length > 200, `mémoire d’équipe : ${name}`);
  }
  const rules = await readFile('AGENTS.md', 'utf8');
  assert.match(rules, /CONSTITUTION\.md/);
  assert.match(rules, /CLAUDE\.md/);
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

test('chaque agent a, dans ses consignes mêmes, le protocole Paperclip concret : curl, variables fournies, rien à installer', async () => {
  // Premier banc réel (15 nov. 2026) : le travail était fait et vérifié, mais l'agent ne savait pas fermer sa tâche ;
  // il a essayé des commandes inventées puis « npx paperclip@latest », un paquet npm sans rapport avec Paperclip.
  const files = await packageFiles();
  for (const member of agentsDuPaquet(files)) {
    assert.ok(member.instructions.trimEnd().endsWith(PROTOCOLE_PAPERCLIP.trimEnd()), member.slug);
  }
  assert.match(PROTOCOLE_PAPERCLIP, /curl -s -X POST "\$PAPERCLIP_API_URL\/api\/issues\/\$PAPERCLIP_TASK_ID\/checkout"/);
  assert.match(PROTOCOLE_PAPERCLIP, /curl -s -X PATCH "\$PAPERCLIP_API_URL\/api\/issues\/\$PAPERCLIP_TASK_ID"/);
  assert.match(PROTOCOLE_PAPERCLIP, /-H "X-Paperclip-Run-Id: \$PAPERCLIP_RUN_ID"/);
  assert.match(PROTOCOLE_PAPERCLIP, /"status":"done"/);
  assert.match(PROTOCOLE_PAPERCLIP, /"status":"blocked"/);
  assert.match(PROTOCOLE_PAPERCLIP, /n’installe jamais rien/);
  assert.doesNotMatch(PROTOCOLE_PAPERCLIP, /npx paperclip/, 'aucune commande à installer, même l’officielle');
  assert.notEqual(versionPaquet(files, 'protocole A'), versionPaquet(files, 'protocole B'), 'changer le protocole met l’équipe à jour');
});

test('les consignes ne lancent plus les agents à la recherche du routeur de modèles, qu’aucun moteur n’utilise', async () => {
  // 15 nov. 2026 : le Décisionnaire passait ses séances à chercher « le routeur » sur des ports inventés (4000, 12995…),
  // parce que ses consignes lui demandaient d'en lire la capacité.
  const files = await packageFiles();
  for (const member of agentsDuPaquet(files)) {
    assert.doesNotMatch(member.instructions, /routeur de modèles|4141|quotas gratuits/, member.slug);
    assert.match(member.instructions, /Ta classe de travail : `(cerveau|code|rapide)`/, member.slug);
  }
  assert.doesNotMatch(files['skills/aumatly-collaboration/SKILL.md']!, /Si le routeur répond|modèles gratuits ont des quotas/);
});
