/**
 * Lancement de l'équipe d'agents : décision de lancement en phrases claires, lecture du paquet, et mise en route dans
 * Paperclip (import la première fois, mise à jour en place quand le paquet change, rien quand il n'a pas changé).
 * Paperclip est ici un vrai serveur HTTP local qui garde ses sociétés et ses agents en mémoire et note chaque écriture.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  activerEquipe, agentsDuPaquet, client, importRequest, lireYaml, packageFiles, separerEntete, versionPaquet,
} from '../scripts/paperclip-import.mjs';
import { PAPERCLIP_PAQUET, alignerBrancheDepot, commandePaperclip, decisionLancement, equipeEnPause, surveiller, versionAuMoins } from '../scripts/agents/equipe.mjs';
import { EventEmitter } from 'node:events';
import { ENV_OPENCODE, configMoteur } from '../scripts/agents/moteurs.mjs';

type Agent = {
  id: string; companyId: string; name: string; adapterType: string; status: string; lifecycleState: string;
  adapterConfig: Record<string, unknown>; runtimeConfig: Record<string, unknown>; metadata: Record<string, unknown> | null;
  permissions: { canCreateAgents?: boolean; canAssignTasks?: boolean }; reportsTo: string | null; instructions: string;
  desiredSkills: string[];
};
type Company = { id: string; name: string; status: string };

async function fakePaperclip() {
  const companies: Company[] = [];
  const agents: Agent[] = [];
  const skills: { id: string; companyId: string; key: string; slug: string; files: Record<string, string> }[] = [];
  const writes: string[] = [];
  const corps: { route: string; body: any }[] = [];
  const issues: { id: string; companyId: string; assigneeAgentId: string; status: string; projectId?: string | null }[] = [];
  const secrets: { id: string; companyId: string; name: string; value: string }[] = [];
  // Modèles qu'OpenCode voit (GET …/adapters/opencode_local/models) : le routeur d'Aumatly par défaut.
  const modelesOpencode = { liste: ['aumatly/cerveau', 'aumatly/code', 'aumatly/rapide', 'ollama/aumatly-local:latest'] };
  let next = 1;
  const id = (prefix: string) => `${prefix}-${next++}`;
  const addAgent = (companyId: string, fields: Partial<Agent> & { name: string }) => {
    const agent: Agent = {
      id: id('agent'), companyId, adapterType: 'opencode_local', status: 'paused', lifecycleState: 'verifying',
      adapterConfig: {}, runtimeConfig: {}, metadata: null, permissions: { canCreateAgents: true }, reportsTo: null,
      instructions: '', desiredSkills: [], ...fields,
    };
    agents.push(agent);
    return agent;
  };
  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : {};
    const url = new URL(req.url ?? '/', 'http://paperclip.local');
    const route = `${req.method} ${url.pathname}`;
    if (req.method !== 'GET') { writes.push(route); corps.push({ route, body }); }
    const send = (status: number, value: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(value)); };
    // Comme Paperclip : les valeurs de `env` des agents ne sont jamais rendues.
    const masque = (agent: Agent) => {
      const env = agent.adapterConfig.env as Record<string, unknown> | undefined;
      if (!env) return agent;
      return { ...agent, adapterConfig: { ...agent.adapterConfig, env: Object.fromEntries(Object.keys(env).map((key) => [key, { type: 'plain', value: '***REDACTED***' }])) } };
    };
    let m: RegExpExecArray | null;
    if (route === 'GET /api/companies') return send(200, companies);
    if ((m = /^GET \/api\/companies\/([^/]+)\/secrets$/.exec(route))) {
      return send(200, secrets.filter((secret) => secret.companyId === m![1]).map(({ value: _value, ...meta }) => meta));
    }
    if ((m = /^POST \/api\/companies\/([^/]+)\/secrets$/.exec(route))) {
      const secret = { id: id('secret'), companyId: m[1]!, name: body.name, value: body.value };
      secrets.push(secret);
      return send(201, { id: secret.id, name: secret.name });
    }
    if ((m = /^POST \/api\/secrets\/([^/]+)\/rotate$/.exec(route))) {
      secrets.find((secret) => secret.id === m![1])!.value = body.value;
      return send(200, {});
    }
    if (route === 'POST /api/companies/import' && body.target.mode === 'existing_company') {
      // Comme Paperclip : seul un import « replace » remplace une compétence importée, en gardant son identifiant.
      assert.equal(body.collisionStrategy, 'replace');
      assert.deepEqual(body.include, { company: false, agents: false, projects: false, issues: false, skills: true });
      for (const [path, content] of Object.entries(body.source.files as Record<string, string>)) {
        const skill = /^skills\/([^/]+)\/(.+)$/.exec(path);
        if (!skill) continue;
        const found = skills.find((item) => item.companyId === body.target.companyId && item.slug === skill[1]);
        if (found) found.files[skill[2]!] = content;
        else skills.push({ id: id('skill'), companyId: body.target.companyId, key: `company/${body.target.companyId}/${skill[1]}`, slug: skill[1]!, files: { [skill[2]!]: content } });
      }
      return send(200, { company: { id: body.target.companyId, action: 'unchanged' }, agents: [], warnings: [], errors: [] });
    }
    if (route === 'POST /api/companies/import') {
      const company = { id: id('company'), name: body.target.newCompanyName, status: 'active' };
      companies.push(company);
      const created = [];
      for (const member of agentsDuPaquet(body.source.files)) {
        const agent = addAgent(company.id, {
          name: member.nom, adapterConfig: { ...member.config }, instructions: member.instructions,
          runtimeConfig: { heartbeat: { ...(member.reveil ?? {}), enabled: false } },
          desiredSkills: member.competences.map((skill: string) => `company/${company.id}/${skill}`),
        });
        created.push({ slug: member.slug, id: agent.id, action: 'created' });
      }
      for (const path of Object.keys(body.source.files)) {
        const skill = /^skills\/([^/]+)\/SKILL\.md$/.exec(path);
        if (skill) skills.push({ id: id('skill'), companyId: company.id, key: `company/${company.id}/${skill[1]}`, slug: skill[1]!, files: { 'SKILL.md': body.source.files[path] } });
      }
      return send(201, { company: { ...company, action: 'created' }, agents: created, warnings: [], errors: [] });
    }
    if ((m = /^GET \/api\/companies\/([^/]+)\/agents$/.exec(route))) return send(200, agents.filter((agent) => agent.companyId === m![1]).map(masque));
    if ((m = /^GET \/api\/companies\/([^/]+)\/issues$/.exec(route))) return send(200, issues.filter((issue) => issue.companyId === m![1]));
    if ((m = /^POST \/api\/companies\/([^/]+)\/agents$/.exec(route))) {
      const agent = addAgent(m[1]!, {
        name: body.name, adapterType: body.adapterType, adapterConfig: body.adapterConfig, runtimeConfig: body.runtimeConfig,
        metadata: body.metadata, reportsTo: body.reportsTo, permissions: body.permissions, instructions: body.instructionsBundle.files['AGENTS.md'],
        desiredSkills: body.desiredSkills,
      });
      return send(201, agent);
    }
    if ((m = /^POST \/api\/companies\/([^/]+)\/archive$/.exec(route))) {
      companies.find((company) => company.id === m![1])!.status = 'archived';
      return send(200, {});
    }
    if ((m = /^PATCH \/api\/companies\/([^/]+)$/.exec(route))) {
      Object.assign(companies.find((company) => company.id === m![1])!, body);
      return send(200, {});
    }
    if ((m = /^GET \/api\/companies\/([^/]+)\/skills$/.exec(route))) return send(200, skills.filter((skill) => skill.companyId === m![1]));
    if ((m = /^GET \/api\/companies\/([^/]+)\/skills\/([^/]+)\/files$/.exec(route))) {
      const path = url.searchParams.get('path') ?? 'SKILL.md';
      return send(200, { path, content: skills.find((skill) => skill.id === m![2])!.files[path] ?? '' });
    }
    if (/^PATCH \/api\/companies\/([^/]+)\/skills\/([^/]+)\/files$/.test(route)) return send(422, { error: 'This skill source is read-only.' });
    const agent = (m = /^\w+ \/api\/agents\/([^/]+)/.exec(route)) ? agents.find((item) => item.id === m![1]) : undefined;
    if (agent) {
      if (route.endsWith('/permissions')) { agent.permissions = { ...agent.permissions, ...body }; return send(200, agent); }
      if (route.endsWith('/skills/sync')) { agent.desiredSkills = [...new Set([...agent.desiredSkills, ...body.desiredSkills])]; return send(200, {}); }
      if (route.endsWith('/skills')) return send(200, { desiredSkills: agent.desiredSkills });
      if (route.endsWith('/instructions-bundle/file')) {
        if (req.method === 'PUT') agent.instructions = body.content;
        return send(200, { path: 'AGENTS.md', content: agent.instructions });
      }
      if (route.endsWith('/wakeup') || route.endsWith('/resume')) return send(200, agent);
      if (req.method === 'PATCH') {
        if (body.adapterType && body.adapterType !== agent.adapterType) {
          // Changement de moteur : Paperclip repart des réglages envoyés et garde `env` s'il n'en reçoit pas.
          const ancien = agent.adapterConfig;
          agent.adapterType = body.adapterType;
          agent.adapterConfig = { ...(body.adapterConfig ?? {}) };
          if (agent.adapterConfig.env === undefined && ancien.env !== undefined) agent.adapterConfig.env = ancien.env;
        } else if (body.adapterConfig) agent.adapterConfig = { ...agent.adapterConfig, ...body.adapterConfig };
        if (body.runtimeConfig) agent.runtimeConfig = body.runtimeConfig;
        if (body.metadata) agent.metadata = body.metadata;
        return send(200, agent);
      }
    }
    if (/^GET \/api\/companies\/[^/]+\/adapters\/opencode_local\/models$/.test(route)) {
      return send(200, modelesOpencode.liste.map((id) => ({ id, label: id })));
    }
    return send(404, { error: `route inconnue ${route}` });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const api = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { api, companies, agents, skills, secrets, writes, corps, issues, addAgent, modelesOpencode, close: () => new Promise<void>((resolve) => server.close(() => resolve())) };
}

test('le paquet se lit tel qu’il est : réglages YAML, en-têtes et consignes', async () => {
  const files = await packageFiles();
  const yaml = lireYaml(files['.paperclip.yaml']!) as {
    agents: Record<string, { runtime: { heartbeat: { enabled: boolean; intervalSec: number } }; permissionGrants: { permissionKey: string }[] }>;
    routines: Record<string, { triggers: { cronExpression: string; timezone: string }[] }>;
  };
  assert.equal(Object.keys(yaml.agents).length, 21);
  assert.equal(yaml.agents.decisionnaire!.runtime.heartbeat.intervalSec, 14400);
  assert.deepEqual(yaml.agents.decisionnaire!.permissionGrants.map((grant) => grant.permissionKey), ['tasks:assign', 'agents:create']);
  assert.equal(yaml.routines['revue-quotidienne']!.triggers[0]!.timezone, 'Europe/Paris');

  const { entete, corps } = separerEntete(files['agents/architecte/AGENTS.md']!);
  assert.equal(entete.name, 'Architecte');
  assert.deepEqual((entete.skills as string[]).slice(0, 1), ['aumatly-collaboration']);
  assert.match(corps, /^# Rôle/);

  const team = agentsDuPaquet(files);
  assert.equal(team.length, 21);
  assert.deepEqual(team.filter((agent) => agent.recrute).map((agent) => agent.slug), ['decisionnaire'], 'seul le Décisionnaire recrute');
  assert.ok(team.every((agent) => agent.adaptateur === 'opencode_local' && /^aumatly\//.test(String(agent.config.model))));
  assert.equal(team.find((agent) => agent.slug === 'decisionnaire')!.reveil!.enabled, true);
  assert.equal(team.find((agent) => agent.slug === 'qa-recette')!.responsable, 'directrice-technique');
});

test('modèle de l’équipe recréé quand son contexte ne correspond plus (Hermes exige 64K), jamais retéléchargé', () => {
  const ollama = { installe: true, joignable: true, modeles: ['qwen3.5:9b-q4_K_M', 'aumatly-local:latest'], contexte: 32768 };
  const agrandir = decisionLancement({ env: {}, cles: [], ollama, paperclip: { joignable: true }, contexte: 65536 });
  assert.equal(agrandir.creerModele, true);
  assert.equal(agrandir.telecharger, false);
  assert.match(agrandir.phrases.join('\n'), /contexte porté à 65536 jetons \(était 32768\)/);
  assert.equal(decisionLancement({ env: {}, cles: [], ollama: { ...ollama, contexte: 65536 }, paperclip: { joignable: true }, contexte: 65536 }).creerModele, false);
  assert.equal(decisionLancement({ env: {}, cles: [], ollama: { ...ollama, contexte: null }, paperclip: { joignable: true }, contexte: 65536 }).creerModele, true, 'contexte illisible : recréé (rapide, rien à télécharger)');
  assert.equal(decisionLancement({ env: {}, cles: [], ollama, paperclip: { joignable: true } }).creerModele, false, 'sans contexte demandé : comme avant');
});

test('modèle de l’équipe refait quand son modèle de base change (MLX de 17 Go → GGUF), téléchargé une seule fois', () => {
  // 15 nov. 2026 : « aumatly-local » avait été fait à partir de la version MLX (nvfp4) de qwen3.5:9b, 17 Go en mémoire
  // avec 64K de contexte sur un Mac de 16 Go. La base est maintenant la version GGUF : le modèle de l'équipe est refait.
  const base = 'qwen3.5:9b-q4_K_M';
  const mlx = { contexte: 65536, format: 'safetensors', quantization: 'nvfp4' };
  const gguf = { contexte: null, format: 'gguf', quantization: 'Q4_K_M' };
  const ollama = { installe: true, joignable: true, modeles: [base, 'aumatly-local:latest'], contexte: 65536, prepare: mlx, base: gguf };
  const refait = decisionLancement({ env: {}, cles: [], ollama, paperclip: { joignable: true }, modeleBase: base, contexte: 65536 });
  assert.equal(refait.creerModele, true);
  assert.equal(refait.telecharger, false);
  assert.match(refait.phrases.join('\n'), /refait à partir de qwen3\.5:9b-q4_K_M \(gguf Q4_K_M, était safetensors nvfp4\), sans rien retélécharger/);

  const pareil = decisionLancement({ env: {}, cles: [], ollama: { ...ollama, prepare: { ...gguf, contexte: 65536 } }, paperclip: { joignable: true }, modeleBase: base, contexte: 65536 });
  assert.equal(pareil.creerModele, false, 'déjà fait à partir de la bonne base : rien à refaire');

  // Base absente mais ancien modèle de l'équipe présent : la base est téléchargée, puis le modèle de l'équipe refait.
  const absente = decisionLancement({
    env: {}, cles: [], paperclip: { joignable: true }, modeleBase: base, contexte: 65536,
    ollama: { installe: true, joignable: true, modeles: ['qwen3.5:9b', 'aumatly-local:latest'], contexte: 65536, prepare: mlx, base: null },
  });
  assert.equal(absente.telecharger, true);
  assert.equal(absente.creerModele, true);
});

test('la version du paquet ne change qu’avec son contenu', async () => {
  const files = await packageFiles();
  assert.equal(versionPaquet(files), versionPaquet({ ...files }));
  assert.notEqual(versionPaquet(files), versionPaquet({ ...files, 'COMPANY.md': `${files['COMPANY.md']}\n` }));
  assert.equal(importRequest(files).pauseAutomations, false, 'les routines tournent dès l’import');
});

test('décision de lancement : pause, Ollama absent, modèle manquant, Paperclip absent, dits en phrases claires', () => {
  const ollamaOk = { installe: true, joignable: true, modeles: ['qwen3.5:9b-q4_K_M', 'aumatly-local:latest'] };
  assert.equal(equipeEnPause({ EQUIPE_AGENTS: 'pause' }), true);
  assert.equal(equipeEnPause({ EQUIPE_AGENTS: 'Pause ' }), true);
  assert.equal(equipeEnPause({}), false);

  const paused = decisionLancement({ env: { EQUIPE_AGENTS: 'pause' }, cles: ['Google Gemini'], ollama: ollamaOk, paperclip: { joignable: true } });
  assert.equal(paused.lancer, false);
  assert.match(paused.phrases.join('\n'), /en pause.*EQUIPE_AGENTS=pause/);

  const ready = decisionLancement({ env: {}, cles: ['Google Gemini', 'OpenRouter'], ollama: ollamaOk, paperclip: { joignable: true } });
  assert.equal(ready.lancer, true);
  assert.equal(ready.telecharger, false);
  assert.equal(ready.creerModele, false);
  assert.equal(ready.demarrerPaperclip, false);
  assert.match(ready.phrases.join('\n'), /Google Gemini, OpenRouter/);

  const noOllama = decisionLancement({ env: {}, cles: ['OpenRouter'], ollama: { installe: false, joignable: false, modeles: [] }, paperclip: { joignable: true } });
  assert.equal(noOllama.lancer, true, 'les modèles en ligne suffisent pour commencer');
  assert.match(noOllama.phrases.join('\n'), /Ollama n’est pas installé.*https:\/\/ollama\.com\/download/);

  const nothing = decisionLancement({ env: {}, cles: [], ollama: { installe: false, joignable: false, modeles: [] }, paperclip: { joignable: true } });
  assert.equal(nothing.lancer, false);
  assert.match(nothing.phrases.join('\n'), /Ollama n’est pas installé : l’équipe ne peut pas travailler/);

  const missing = decisionLancement({ env: {}, cles: [], ollama: { installe: true, joignable: true, modeles: [] }, paperclip: { joignable: false } });
  assert.equal(missing.lancer, true);
  assert.equal(missing.telecharger, true);
  assert.equal(missing.creerModele, true);
  assert.equal(missing.demarrerPaperclip, true);
  const said = missing.phrases.join('\n');
  assert.match(said, /modèle installé sur ce Mac/, 'décision du fondateur : aucune clé n’est requise');
  assert.doesNotMatch(said, /Aucune clé gratuite/, 'ne pousse plus vers des quotas commerciaux');
  assert.match(said, /qwen3\.5:9b-q4_K_M absent : téléchargement/);
  assert.match(said, /Paperclip ne répond pas : démarrage/);

  const asleep = decisionLancement({ env: {}, cles: ['OpenRouter'], ollama: { installe: true, joignable: false, modeles: [] }, paperclip: { joignable: true } });
  assert.equal(asleep.telecharger, false, 'Ollama éteint : rien à télécharger tant qu’il ne répond pas');
  assert.match(asleep.phrases.join('\n'), /Ollama ne répond pas/);
});

test('Paperclip épinglé dans une version qui ne réveille jamais un agent sur son propre commentaire', () => {
  // paperclipai/paperclip#13513 (signalé en 2026.831.1) : le commentaire d'un agent le réveillait lui-même, en boucle.
  // Vérifié dans le code de 2026.1106.0 : un commentaire écrit par une séance de l'agent assigné ne le réveille plus, et un
  // jeton d'agent expiré ou faux est refusé au lieu d'être pris pour le fondateur. On ne redescend jamais en dessous.
  assert.equal(versionAuMoins('paperclipai@2026.831.1', '2026.1106.0'), false);
  assert.equal(versionAuMoins('paperclipai@2026.1106.0', '2026.1106.0'), true);
  assert.equal(versionAuMoins('paperclipai@2027.105.2', '2026.1106.0'), true);
  assert.equal(versionAuMoins(PAPERCLIP_PAQUET, '2026.1106.0'), true);
});

test('Paperclip démarre avec un Node assez récent, téléchargé au besoin', () => {
  assert.deepEqual(commandePaperclip({ versionNode: '22.12.0', plateforme: 'darwin' }).args.slice(0, 3), ['--yes', '-p', 'node@24']);
  const recent = commandePaperclip({ versionNode: '24.11.1', plateforme: 'darwin' });
  assert.equal(recent.commande, 'npx');
  assert.ok(!recent.args.includes('node@24'));
  assert.deepEqual(recent.args.slice(-2), ['paperclipai', 'run']);
  assert.match(recent.args.join(' '), /-p paperclipai@\d{4}\.\d+\.\d+/, 'version de Paperclip vérifiée, pas « la dernière »');
  assert.equal(commandePaperclip({ versionNode: '24.11.1', plateforme: 'win32' }).commande, 'npx.cmd');
  // 21 nov. 2026 : une définition de service macOS de Paperclip laissée par une autre installation (périmée, jamais
  // chargée) faisait échouer ses vérifications de démarrage (« Doctor found blocking issues ») : l'équipe ne démarrait
  // plus. Aumatly lance Paperclip lui-même, au premier plan ; les vérifications de ce service ne le concernent pas.
  assert.equal(recent.env.PAPERCLIP_SERVICE_MANAGED, '1');
  // 21 nov. 2026 : Paperclip s'est arrêté net, son fil d'écriture du journal (mise en forme lisible) ayant disparu
  // (« the worker has exited »). En mode production, il écrit son journal directement, sans ce fil.
  assert.equal(recent.env.NODE_ENV, 'production');
});

test('Paperclip qui s’arrête en cours de route : relancé, cinq fois par heure au plus', () => {
  const horloge = { t: Date.parse('2026-11-21T12:45:00Z') };
  const lignes: string[] = [];
  const enfants: EventEmitter[] = [];
  const lancer = () => { const enfant = new EventEmitter(); enfants.push(enfant); return enfant; };
  surveiller({ lancer, nom: 'Paperclip', say: (ligne: string) => lignes.push(ligne), maintenant: () => horloge.t })(lancer());
  for (let i = 0; i < 5; i++) { horloge.t += 60_000; enfants.at(-1)!.emit('exit', 1, null); }
  assert.equal(enfants.length, 6, 'cinq relances');
  assert.match(lignes[0]!, /Paperclip s’est arrêté \(code 1\) : redémarrage/);
  enfants.at(-1)!.emit('exit', 1, null);
  assert.equal(enfants.length, 6, 'pas de sixième relance dans l’heure');
  assert.match(lignes.at(-1)!, /5 fois en une heure.*plus relancé/);
  // Une heure plus tard, les anciens arrêts ne comptent plus.
  const autre: EventEmitter[] = [];
  const lancerAutre = () => { const enfant = new EventEmitter(); autre.push(enfant); return enfant; };
  surveiller({ lancer: lancerAutre, nom: 'Paperclip', say: () => {}, maintenant: () => horloge.t })(lancerAutre());
  for (let i = 0; i < 5; i++) { horloge.t += 15 * 60_000; autre.at(-1)!.emit('exit', null, 'SIGKILL'); }
  assert.equal(autre.length, 6, 'arrêts espacés d’un quart d’heure : toujours relancé');
});

test('première mise en route : import, réglages de l’équipe, ancienne équipe sous Claude archivée après coup', async (t) => {
  const paperclip = await fakePaperclip();
  t.after(() => paperclip.close());
  paperclip.companies.push({ id: 'old', name: 'Aumatly', status: 'active' });
  paperclip.addAgent('old', { name: 'Décisionnaire', adapterType: 'claude_local' });
  const files = await packageFiles();
  const { call } = client({ api: paperclip.api });

  const result = await activerEquipe({ call, files, etat: {}, opencode: '/Users/fondateur/.opencode/bin/opencode' });
  assert.equal(result.importe, true);
  assert.equal(paperclip.writes.filter((write) => write === 'POST /api/companies/import').length, 1);
  assert.ok(paperclip.writes.indexOf('POST /api/companies/old/archive') > paperclip.writes.indexOf('POST /api/companies/import'), 'archivée seulement une fois la nouvelle équipe créée');
  assert.equal(paperclip.companies.find((company) => company.id === 'old')!.status, 'archived');

  const team = paperclip.agents.filter((agent) => agent.companyId === result.societe.id);
  assert.equal(team.length, 21);
  const ceo = team.find((agent) => agent.name === 'Décisionnaire')!;
  assert.equal((ceo.runtimeConfig.heartbeat as { enabled: boolean }).enabled, true, 'réveils réactivés selon le paquet');
  assert.equal(ceo.permissions.canCreateAgents, true);
  assert.ok(team.filter((agent) => agent !== ceo).every((agent) => agent.permissions.canCreateAgents === false), 'seul le Décisionnaire recrute');
  assert.ok(team.every((agent) => agent.permissions.canAssignTasks === true), 'chacun peut confier une tâche à un collègue');
  assert.ok(team.every((agent) => agent.adapterConfig.command === '/Users/fondateur/.opencode/bin/opencode'));
  assert.ok(team.every((agent) => Number(agent.adapterConfig.helloProbeTimeoutSec) >= 300), 'vérification patiente avec le modèle local');
  assert.ok(team.every((agent) => typeof agent.metadata?.aumatlySlug === 'string'), 'chaque agent garde son identifiant du paquet');
  assert.equal(result.etat.version, versionPaquet(files));
  assert.equal(result.etat.societe, result.societe.id);

  assert.equal(result.jetonGithub, false, 'dépôt privé sans jeton GitHub : signalé au fondateur');

  paperclip.secrets.push({ id: 'manuel', companyId: result.societe.id, name: 'GITHUB_TOKEN', value: 'posé à la main' });
  paperclip.writes.length = 0;
  const again = await activerEquipe({ call, files, etat: result.etat, opencode: '/Users/fondateur/.opencode/bin/opencode' });
  assert.equal(again.jetonGithub, true);
  assert.equal(again.importe, false);
  assert.equal(again.misAJour, false);
  assert.deepEqual(paperclip.writes, [], 'paquet inchangé : aucune écriture, une pause décidée dans Paperclip est respectée');
});

test('paquet modifié : mise à jour en place, sans recréer la société ni perdre ses tâches', async (t) => {
  const paperclip = await fakePaperclip();
  t.after(() => paperclip.close());
  const files = await packageFiles();
  const { call } = client({ api: paperclip.api });
  const first = await activerEquipe({ call, files, etat: {} });
  const companyId = first.societe.id;
  // Un agent du paquet a disparu de Paperclip (supprimé à la main) et des consignes ont changé dans le dépôt.
  const removed = paperclip.agents.findIndex((agent) => agent.name === 'Rédacteur');
  paperclip.agents.splice(removed, 1);
  const changed = {
    ...files,
    'agents/qa-recette/AGENTS.md': `${files['agents/qa-recette/AGENTS.md']}\n# Nouveau\n\nToujours rejouer le parcours complet.\n`,
    'skills/aumatly-collaboration/SKILL.md': `${files['skills/aumatly-collaboration/SKILL.md']}\nRègle ajoutée.\n`,
  };
  paperclip.writes.length = 0;

  const result = await activerEquipe({ call, files: changed, etat: first.etat });
  assert.equal(result.importe, false);
  assert.equal(result.misAJour, true);
  assert.equal(result.societe.id, companyId, 'même société');
  const qa = paperclip.agents.find((agent) => agent.name === 'QA & recette')!;
  assert.match(qa.instructions, /Toujours rejouer le parcours complet/);
  assert.doesNotMatch(qa.instructions, /^---/, 'consignes sans l’en-tête YAML, comme à l’import');
  const unchanged = paperclip.agents.find((agent) => agent.name === 'Architecte')!;
  assert.ok(!paperclip.writes.includes(`PUT /api/agents/${unchanged.id}/instructions-bundle/file`), 'consignes inchangées : pas réécrites');
  const writer = paperclip.agents.find((agent) => agent.name === 'Rédacteur' && agent.companyId === companyId)!;
  assert.ok(writer, 'agent manquant recréé');
  assert.equal(writer.metadata?.aumatlySlug, 'redacteur');
  assert.equal(writer.reportsTo, paperclip.agents.find((agent) => agent.name === 'Produit & UX')!.id, 'rattaché à son responsable');
  assert.ok(writer.desiredSkills.includes(`company/${companyId}/aumatly-collaboration`), 'recréé avec les règles communes');
  assert.ok(writer.desiredSkills.includes('paperclipai/paperclip/paperclip'), 'et l’API des tâches de Paperclip');
  const skill = paperclip.skills.find((item) => item.companyId === companyId && item.slug === 'aumatly-collaboration')!;
  assert.match(skill.files['SKILL.md']!, /Règle ajoutée/);
  assert.equal(paperclip.skills.filter((item) => item.companyId === companyId && item.slug === 'aumatly-collaboration').length, 1, 'remplacée, pas dupliquée');
  assert.equal(paperclip.writes.filter((write) => write === 'POST /api/companies/import').length, 1, 'un seul import, pour les compétences changées');
  assert.equal(result.etat.version, versionPaquet(changed));
});

test('EQUIPE_AGENTS=pause met la société en pause ; la retirer la relance, sans toucher une pause décidée ailleurs', async (t) => {
  const paperclip = await fakePaperclip();
  t.after(() => paperclip.close());
  const files = await packageFiles();
  const { call } = client({ api: paperclip.api });
  const first = await activerEquipe({ call, files, etat: {} });
  const company = paperclip.companies.find((item) => item.id === first.societe.id)!;

  const paused = await activerEquipe({ call, files, etat: first.etat, pause: true });
  assert.equal(company.status, 'paused');
  assert.equal(paused.etat.pauseAumatly, true);

  const resumed = await activerEquipe({ call, files, etat: paused.etat });
  assert.equal(company.status, 'active');
  assert.equal(resumed.etat.pauseAumatly, false);

  company.status = 'paused'; // mise en pause par le fondateur dans Paperclip
  await activerEquipe({ call, files, etat: resumed.etat });
  assert.equal(company.status, 'paused', 'une pause décidée dans Paperclip reste en place');
});

test('Paperclip en mode authentifié sans clé : la marche à suivre est dite', async (t) => {
  const server = createServer((_req, res) => { res.writeHead(401, { 'content-type': 'application/json' }); res.end('{"error":"Unauthorized"}'); });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const { call } = client({ api: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, apiKey: '' });
  await assert.rejects(call('GET', '/api/companies'), /clé Board.*PAPERCLIP_API_KEY/);
});

test('jeton GitHub de .env : rangé dans les secrets de Paperclip, remplacé s’il change, jamais gardé en clair', async (t) => {
  const paperclip = await fakePaperclip();
  t.after(() => paperclip.close());
  const files = await packageFiles();
  const { call } = client({ api: paperclip.api });
  const token = `github_pat_${'A'.repeat(82)}`;
  const first = await activerEquipe({ call, files, etat: {}, jetonGithub: token });
  const stored = paperclip.secrets.filter((secret) => secret.companyId === first.societe.id);
  assert.deepEqual(stored.map((secret) => [secret.name, secret.value]), [['GITHUB_TOKEN', token]]);
  assert.equal(first.jetonGithub, true);
  assert.ok(!JSON.stringify(first.etat).includes(token), 'l’état garde une empreinte, jamais le jeton');

  paperclip.writes.length = 0;
  const same = await activerEquipe({ call, files, etat: first.etat, jetonGithub: token });
  assert.deepEqual(paperclip.writes, [], 'même jeton : rien à écrire');

  const renewed = `github_pat_${'B'.repeat(82)}`;
  await activerEquipe({ call, files, etat: same.etat, jetonGithub: renewed });
  assert.deepEqual(paperclip.writes, [`POST /api/secrets/${stored[0]!.id}/rotate`]);
  assert.equal(paperclip.secrets.find((secret) => secret.id === stored[0]!.id)!.value, renewed);
});

test('un jeton GitHub posé à la main dans Paperclip n’est jamais remplacé', async (t) => {
  const paperclip = await fakePaperclip();
  t.after(() => paperclip.close());
  const files = await packageFiles();
  const { call } = client({ api: paperclip.api });
  const first = await activerEquipe({ call, files, etat: {} });
  paperclip.secrets.push({ id: 'manuel', companyId: first.societe.id, name: 'GITHUB_TOKEN', value: 'posé à la main' });
  paperclip.writes.length = 0;
  await activerEquipe({ call, files, etat: first.etat, jetonGithub: `github_pat_${'C'.repeat(82)}` });
  assert.deepEqual(paperclip.writes, []);
  assert.equal(paperclip.secrets.find((secret) => secret.id === 'manuel')!.value, 'posé à la main');
});

test('Paperclip 2026.1106.0 ne montre pas l’état de vie des agents : « idle » compte comme prêt, et le Décisionnaire est réveillé', async (t) => {
  // 15 nov. 2026 : sur le vrai Paperclip, l'API des agents ne renvoie que `status` ; le lancement annonçait « 0/21 agents
  // prêts » et ne réveillait jamais le Décisionnaire après une mise à jour.
  const paperclip = await fakePaperclip();
  t.after(() => paperclip.close());
  const files = await packageFiles();
  const { call } = client({ api: paperclip.api });
  const first = await activerEquipe({ call, files, etat: {} });
  for (const agent of paperclip.agents.filter((item) => item.companyId === first.societe.id)) {
    delete (agent as Partial<typeof agent>).lifecycleState;
    agent.status = 'idle';
  }
  paperclip.writes.length = 0;
  const again = await activerEquipe({ call, files, etat: first.etat });
  assert.equal(again.prets, 21);
  const ceo = paperclip.agents.find((agent) => agent.companyId === first.societe.id && agent.name === 'Décisionnaire')!;
  assert.deepEqual(paperclip.writes.filter((write) => write.endsWith('/wakeup')), [`POST /api/agents/${ceo.id}/wakeup`]);
  assert.equal(again.etat.reveil, versionPaquet(files));
  paperclip.writes.length = 0;
  await activerEquipe({ call, files, etat: again.etat });
  assert.deepEqual(paperclip.writes.filter((write) => write.endsWith('/wakeup')), [], 'une seule fois par version');
});

test('un Décisionnaire resté « error » après une séance ratée est réveillé : la cause a pu être corrigée depuis', async (t) => {
  // 15 nov. 2026 : après la correction du modèle, le Décisionnaire gardait le statut « error » de sa séance ratée ; le
  // lancement attendait qu'il soit « prêt » pour le réveiller, et il ne l'était jamais sans être réveillé.
  const paperclip = await fakePaperclip();
  t.after(() => paperclip.close());
  const files = await packageFiles();
  const { call } = client({ api: paperclip.api });
  const first = await activerEquipe({ call, files, etat: {} });
  for (const agent of paperclip.agents.filter((item) => item.companyId === first.societe.id)) {
    delete (agent as Partial<typeof agent>).lifecycleState;
    agent.status = 'idle';
  }
  const ceo = paperclip.agents.find((agent) => agent.companyId === first.societe.id && agent.name === 'Décisionnaire')!;
  ceo.status = 'error';
  paperclip.writes.length = 0;
  const again = await activerEquipe({ call, files, etat: first.etat });
  assert.deepEqual(paperclip.writes.filter((write) => write.endsWith('/wakeup')), [`POST /api/agents/${ceo.id}/wakeup`]);
  assert.equal(again.etat.reveil, versionPaquet(files));
});

test('le Décisionnaire est réveillé dans sa tâche du projet (dépôt cloné), pas dans un dossier vide', async (t) => {
  // 15 nov. 2026 : réveillé sans tâche, il travaillait dans un dossier de secours vide et réécrivait des documents au hasard.
  const paperclip = await fakePaperclip();
  t.after(() => paperclip.close());
  const files = await packageFiles();
  const { call } = client({ api: paperclip.api });
  const first = await activerEquipe({ call, files, etat: {} });
  for (const agent of paperclip.agents.filter((item) => item.companyId === first.societe.id)) {
    delete (agent as Partial<typeof agent>).lifecycleState;
    agent.status = 'idle';
  }
  const ceo = paperclip.agents.find((agent) => agent.companyId === first.societe.id && agent.name === 'Décisionnaire')!;
  paperclip.issues.push(
    { id: 'faite', companyId: first.societe.id, assigneeAgentId: ceo.id, status: 'done', projectId: 'projet' },
    { id: 'feuille-de-route', companyId: first.societe.id, assigneeAgentId: ceo.id, status: 'in_progress', projectId: 'projet' },
  );
  await activerEquipe({ call, files, etat: first.etat });
  const reveil = paperclip.corps.find((ecrit) => ecrit.route === `POST /api/agents/${ceo.id}/wakeup`)!;
  assert.deepEqual(reveil.body.payload, { issueId: 'feuille-de-route' });
});

const MOTEURS_ESSAI = {
  hermes: configMoteur('hermes', { modele: 'aumatly-local:latest', commande: '/b/hermes-equipe', contexte: 65536, hermesHome: '/a/hermes' }),
  codex: configMoteur('codex', { modele: 'aumatly-local:latest', commande: '/b/codex-equipe', contexte: 65536 }),
};

test('chaque agent reçoit le moteur choisi pour sa classe, une seule écriture par changement, et revient à OpenCode si le banc le dit', async (t) => {
  const paperclip = await fakePaperclip();
  t.after(() => paperclip.close());
  const files = await packageFiles();
  const { call } = client({ api: paperclip.api });
  const first = await activerEquipe({ call, files, etat: {} });
  const agentDe = (nom: string) => paperclip.agents.find((agent) => agent.companyId === first.societe.id && agent.name === nom)!;

  const moteurs = { choix: { cerveau: 'hermes', code: 'codex', rapide: 'opencode' }, reglages: MOTEURS_ESSAI };
  const second = await activerEquipe({ call, files, etat: first.etat, moteurs });
  assert.equal(agentDe('Décisionnaire').adapterType, 'hermes_local');
  assert.equal(agentDe('Décisionnaire').adapterConfig.model, 'aumatly-local:latest');
  assert.deepEqual(agentDe('Décisionnaire').adapterConfig.env, { HERMES_HOME: '/a/hermes', OPENAI_API_KEY: 'ollama' }, 'pas les variables d’OpenCode');
  assert.equal(agentDe('Dev web interface').adapterType, 'codex_local');
  assert.equal(agentDe('Dev web interface').adapterConfig.engine, 'cli');
  assert.equal(agentDe('Rédacteur').adapterType, 'opencode_local');
  assert.equal(agentDe('Rédacteur').adapterConfig.model, 'aumatly/rapide');

  paperclip.writes.length = 0;
  const troisieme = await activerEquipe({ call, files, etat: second.etat, moteurs });
  assert.deepEqual(paperclip.writes.filter((write) => write.startsWith('PATCH /api/agents/')), [], 'déjà en place : rien à réécrire');

  await activerEquipe({ call, files, etat: troisieme.etat, moteurs: { choix: { cerveau: 'opencode', code: 'opencode', rapide: 'opencode' }, reglages: MOTEURS_ESSAI } });
  assert.equal(agentDe('Décisionnaire').adapterType, 'opencode_local');
  assert.equal(agentDe('Décisionnaire').adapterConfig.model, 'aumatly/cerveau');
  assert.ok((agentDe('Décisionnaire').adapterConfig.env as Record<string, string>).PAPERCLIP_OPENCODE_PROVIDERS, 'réglages d’OpenCode remis');
});

test('agents OpenCode de l’équipe : la même patience que le banc face au modèle local, réglages du paquet gardés', async (t) => {
  // 15 nov. 2026 : la séance du banc sous OpenCode abandonnait sa première requête à 5 minutes, deux fois de suite.
  const paperclip = await fakePaperclip();
  t.after(() => paperclip.close());
  const files = await packageFiles();
  const { call } = client({ api: paperclip.api });
  const first = await activerEquipe({ call, files, etat: {} });
  const equipe = () => paperclip.agents.filter((agent) => agent.companyId === first.societe.id);
  assert.ok(equipe().length > 0);
  for (const agent of equipe()) {
    const env = agent.adapterConfig.env as Record<string, string>;
    assert.equal(env.OPENCODE_CONFIG_CONTENT, ENV_OPENCODE.OPENCODE_CONFIG_CONTENT, agent.name);
    assert.equal(env.OPENCODE_ALLOW_ALL_MODELS, 'true');
    assert.ok(env.PAPERCLIP_OPENCODE_PROVIDERS, 'variables du paquet gardées');
  }
  paperclip.writes.length = 0;
  await activerEquipe({ call, files, etat: { ...(await activerEquipe({ call, files, etat: first.etat })).etat } });
  assert.deepEqual(paperclip.writes.filter((write) => write.startsWith('PATCH /api/agents/') && !write.endsWith('/permissions')), [], 'déjà en place : rien à réécrire');
});

test('l’équipe se retrouve même quand plus aucun agent n’est sous OpenCode, et la société du banc n’est jamais prise pour elle', async (t) => {
  const paperclip = await fakePaperclip();
  t.after(() => paperclip.close());
  const files = await packageFiles();
  const { call } = client({ api: paperclip.api });
  paperclip.companies.push({ id: 'banc', name: 'Aumatly — banc d’essai des moteurs', status: 'active' });
  paperclip.addAgent('banc', { name: 'Banc — OpenCode', adapterType: 'opencode_local', adapterConfig: { model: 'aumatly/code' }, metadata: { aumatlyBanc: 'opencode' } });
  const first = await activerEquipe({ call, files, etat: {} });
  assert.notEqual(first.societe.id, 'banc');
  const moteurs = { choix: { cerveau: 'hermes', code: 'codex', rapide: 'hermes' }, reglages: MOTEURS_ESSAI };
  await activerEquipe({ call, files, etat: first.etat, moteurs });
  // État perdu (~/.aumatly effacé) : l'équipe est retrouvée par ses agents, pas réimportée.
  const again = await activerEquipe({ call, files, etat: {}, moteurs });
  assert.equal(again.societe.id, first.societe.id);
  assert.equal(paperclip.writes.filter((write) => write === 'POST /api/companies/import').length, 1);
  assert.equal(paperclip.companies.find((company) => company.id === 'banc')!.status, 'active', 'le banc n’est jamais archivé');
});

test('OpenCode 2 ignore le fournisseur du routeur : les agents passent sur le modèle d’Ollama qu’il voit, sans rien casser sinon', async (t) => {
  // 15 nov. 2026 : après la mise à jour automatique d'OpenCode, « Model unavailable: aumatly/cerveau » à chaque séance ;
  // OpenCode ne listait plus que ses modèles et ceux d'Ollama (dont ollama/aumatly-local:latest).
  const paperclip = await fakePaperclip();
  t.after(() => paperclip.close());
  const files = await packageFiles();
  const { call } = client({ api: paperclip.api });
  const first = await activerEquipe({ call, files, etat: {} });
  const team = () => paperclip.agents.filter((agent) => agent.companyId === first.societe.id);
  assert.ok(team().every((agent) => String(agent.adapterConfig.model).startsWith('aumatly/')), 'routeur visible : rien ne change');

  paperclip.modelesOpencode.liste = ['ollama/aumatly-local:latest', 'ollama/qwen3.5:9b', 'opencode/big-pickle'];
  await activerEquipe({ call, files, etat: first.etat });
  assert.ok(team().every((agent) => agent.adapterConfig.model === 'ollama/aumatly-local:latest'), 'modèle préparé d’Ollama, jamais un modèle hébergé');

  paperclip.modelesOpencode.liste = [];
  await activerEquipe({ call, files, etat: first.etat });
  assert.ok(team().every((agent) => agent.adapterConfig.model === 'ollama/aumatly-local:latest'), 'liste vide (OpenCode injoignable) : on garde le dernier réglage valable');
});

test('le dépôt de l’équipe est placé sur la branche du projet (Paperclip le laissait sur main), sans jamais écraser un travail en cours', async () => {
  // 15 nov. 2026 : le clone géré par Paperclip était sur « main », sans paperclip/ ni la feuille de route : l'équipe
  // aurait travaillé sur une vieille version du produit.
  const { mkdtempSync: tmp, writeFileSync: ecrire } = await import('node:fs');
  const { execFileSync } = await import('node:child_process');
  const origine = tmp(join(tmpdir(), 'depot-origine-'));
  const git = (dossier: string, ...args: string[]) => execFileSync('git', ['-C', dossier, ...args], { encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });
  git(origine, 'init', '-q', '-b', 'main');
  ecrire(join(origine, 'LISEZMOI.md'), 'vieux\n');
  git(origine, 'add', '.');
  git(origine, 'commit', '-q', '-m', 'vieux');
  git(origine, 'checkout', '-q', '-b', 'plan-de-controle');
  ecrire(join(origine, 'ROADMAP.md'), 'réel\n');
  git(origine, 'add', '.');
  git(origine, 'commit', '-q', '-m', 'réel');
  git(origine, 'checkout', '-q', 'main');
  const clone = tmp(join(tmpdir(), 'depot-equipe-'));
  execFileSync('git', ['clone', '-q', origine, clone]);
  assert.equal(git(clone, 'rev-parse', '--abbrev-ref', 'HEAD').trim(), 'main');

  assert.equal(alignerBrancheDepot({ dossier: clone, ref: 'plan-de-controle' }), 'basculee');
  assert.equal(git(clone, 'rev-parse', '--abbrev-ref', 'HEAD').trim(), 'plan-de-controle');
  assert.equal(readFileSync(join(clone, 'ROADMAP.md'), 'utf8'), 'réel\n');
  assert.equal(alignerBrancheDepot({ dossier: clone, ref: 'plan-de-controle' }), 'deja');

  git(clone, 'checkout', '-q', 'main');
  ecrire(join(clone, 'LISEZMOI.md'), 'modifié par un agent\n');
  assert.equal(alignerBrancheDepot({ dossier: clone, ref: 'plan-de-controle' }), 'modifie', 'travail en cours : rien n’est touché');
  assert.equal(git(clone, 'rev-parse', '--abbrev-ref', 'HEAD').trim(), 'main');
  assert.equal(alignerBrancheDepot({ dossier: join(clone, 'absent'), ref: 'plan-de-controle' }), 'absent');
});
