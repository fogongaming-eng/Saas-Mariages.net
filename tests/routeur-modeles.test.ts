/**
 * Routeur de modèles de l'équipe d'agents : il enchaîne les fournisseurs gratuits et finit toujours par le modèle
 * local, sans jamais bloquer l'équipe. Les fournisseurs sont de vrais serveurs HTTP locaux qui jouent les réponses
 * d'OpenRouter, de Gemini ou d'Ollama (saturation, quota du jour, flux SSE, flux cassé, lenteur).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { startRouter } from '../scripts/agents/routeur.mjs';

type Behaviour = (req: IncomingMessage, res: ServerResponse, body: { model?: string; stream?: boolean }) => void | Promise<void>;

async function fakeProvider(behaviour: Behaviour) {
  const calls: { model?: string; authorization?: string }[] = [];
  let active = 0;
  let maxActive = 0;
  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : {};
    calls.push({ model: body.model, authorization: req.headers.authorization });
    active += 1;
    maxActive = Math.max(maxActive, active);
    try { await behaviour(req, res, body); } finally { active -= 1; }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  return { url, calls, maxActive: () => maxActive, close: () => new Promise<void>((resolve) => server.close(() => resolve())) };
}

const completion = (text: string) => JSON.stringify({ id: 'x', object: 'chat.completion', choices: [{ index: 0, message: { role: 'assistant', content: text }, finish_reason: 'stop' }] });
const ok = (text: string): Behaviour => (_req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(completion(text)); };

function config(urls: Record<string, string>, classes: Record<string, { fournisseur: string; modele: string }[]>) {
  return {
    fournisseurs: {
      a: { nom: 'Fournisseur A', url: urls.a, cles: ['CLE_A'] },
      b: { nom: 'Fournisseur B', url: urls.b, cles: ['CLE_B'] },
      local: { nom: 'Ollama (ce Mac)', url: urls.local, local: true, simultanes: 1 },
    },
    classes,
  };
}

const ask = (port: number, model: string, extra: Record<string, unknown> = {}, headers: Record<string, string> = {}) => fetch(`http://127.0.0.1:${port}/v1/chat/completions`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', ...headers },
  body: JSON.stringify({ model, messages: [{ role: 'user', content: 'Bonjour' }], ...extra }),
});

test('repli : un fournisseur saturé passe la main au suivant et reste en pause le temps indiqué', async (t) => {
  const a = await fakeProvider((_req, res) => { res.writeHead(429, { 'retry-after': '120' }); res.end('{"error":{"message":"Rate limit exceeded"}}'); });
  const b = await fakeProvider(ok('réponse de B'));
  const local = await fakeProvider(ok('réponse locale'));
  const router = await startRouter({ port: 0, config: config({ a: a.url, b: b.url, local: local.url }, { code: [{ fournisseur: 'a', modele: 'modele-a' }, { fournisseur: 'b', modele: 'modele-b' }, { fournisseur: 'local', modele: 'qwen3.5:9b' }] }), env: { CLE_A: 'cle-a', CLE_B: 'cle-b' } });
  t.after(async () => { await router.close(); await a.close(); await b.close(); await local.close(); });

  const first = await ask(router.port, 'aumatly/code');
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('x-aumatly-fournisseur'), 'b');
  assert.equal((await first.json()).choices[0].message.content, 'réponse de B');
  assert.deepEqual(a.calls.map((call) => call.model), ['modele-a'], 'le modèle demandé au fournisseur est le sien');
  assert.equal(a.calls[0]!.authorization, 'Bearer cle-a');
  assert.equal(b.calls[0]!.model, 'modele-b');

  const second = await ask(router.port, 'code');
  assert.equal(second.headers.get('x-aumatly-fournisseur'), 'b');
  assert.equal(a.calls.length, 1, 'en pause : pas redemandé à chaque requête');
  const health = await (await fetch(`http://127.0.0.1:${router.port}/sante`)).json();
  const paused = health.fournisseurs.find((item: { id: string }) => item.id === 'a');
  assert.ok(paused.pauseJusqua, 'la pause se voit dans l’état');
  assert.equal(local.calls.length, 0, 'le modèle local n’a pas servi tant qu’un fournisseur en ligne répondait');
});

test('quota du jour épuisé : pause jusqu’au lendemain ; sans aucune clé, seul le modèle local sert', async (t) => {
  const now = Date.UTC(2026, 10, 15, 14, 0, 0);
  const a = await fakeProvider((_req, res) => { res.writeHead(429); res.end('{"error":{"message":"Rate limit exceeded: free-models-per-day"}}'); });
  const b = await fakeProvider(ok('réponse de B'));
  const local = await fakeProvider(ok('réponse locale'));
  const cfg = config({ a: a.url, b: b.url, local: local.url }, { code: [{ fournisseur: 'a', modele: 'modele-a' }, { fournisseur: 'b', modele: 'modele-b' }, { fournisseur: 'local', modele: 'qwen3.5:9b' }] });
  const router = await startRouter({ port: 0, config: cfg, env: { CLE_A: 'cle-a' }, now: () => now });
  t.after(async () => { await router.close(); await a.close(); await b.close(); await local.close(); });

  const response = await ask(router.port, 'code');
  assert.equal(response.headers.get('x-aumatly-fournisseur'), 'local', 'B n’a pas de clé : sauté ; A au quota : local');
  assert.equal(b.calls.length, 0);
  const health = await (await fetch(`http://127.0.0.1:${router.port}/sante`)).json();
  const a2 = health.fournisseurs.find((item: { id: string }) => item.id === 'a');
  assert.equal(a2.pauseJusqua, new Date(Date.UTC(2026, 10, 16, 0, 5, 0)).toISOString(), 'repris le lendemain');
  assert.equal(health.fournisseurs.find((item: { id: string }) => item.id === 'b').cle, false);
  assert.doesNotMatch(JSON.stringify(health), /cle-a/, 'aucune clé dans l’état');
});

test('flux SSE transmis tel quel ; un flux cassé après le début échoue sans basculer au milieu', async (t) => {
  const events = ['data: {"choices":[{"delta":{"content":"Bon"}}]}\n\n', 'data: {"choices":[{"delta":{"content":"jour"}}]}\n\n', 'data: [DONE]\n\n'];
  const streaming = await fakeProvider(async (_req, res) => {
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    for (const event of events) { res.write(event); await new Promise((resolve) => setTimeout(resolve, 10)); }
    res.end();
  });
  const broken = await fakeProvider(async (_req, res) => {
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.write(events[0]);
    await new Promise((resolve) => setTimeout(resolve, 20));
    res.socket?.destroy();
  });
  const local = await fakeProvider(ok('réponse locale'));
  const router = await startRouter({ port: 0, config: config({ a: streaming.url, b: broken.url, local: local.url }, {
    code: [{ fournisseur: 'a', modele: 'modele-a' }],
    cerveau: [{ fournisseur: 'b', modele: 'modele-b' }, { fournisseur: 'local', modele: 'qwen3.5:9b' }],
  }), env: { CLE_A: 'cle-a', CLE_B: 'cle-b' } });
  t.after(async () => { await router.close(); await streaming.close(); await broken.close(); await local.close(); });

  const response = await ask(router.port, 'code', { stream: true });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') ?? '', /text\/event-stream/);
  assert.equal(await response.text(), events.join(''));

  const cut = await ask(router.port, 'cerveau', { stream: true });
  assert.equal(cut.status, 200);
  await assert.rejects(cut.text(), 'le client voit le flux interrompu');
  assert.equal(local.calls.length, 0, 'pas de second modèle au milieu d’une réponse');
});

test('modèle local : une seule requête à la fois, les autres attendent leur tour', async (t) => {
  const local = await fakeProvider(async (_req, res) => {
    await new Promise((resolve) => setTimeout(resolve, 60));
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(completion('locale'));
  });
  const router = await startRouter({ port: 0, config: { fournisseurs: { local: { nom: 'Ollama (ce Mac)', url: local.url, local: true, simultanes: 1 } }, classes: { rapide: [{ fournisseur: 'local', modele: 'qwen3.5:9b' }] } }, env: {} });
  t.after(async () => { await router.close(); await local.close(); });
  const responses = await Promise.all(Array.from({ length: 5 }, () => ask(router.port, 'rapide')));
  assert.deepEqual(responses.map((response) => response.status), [200, 200, 200, 200, 200]);
  assert.equal(local.maxActive(), 1);
  assert.equal(local.calls.length, 5);
});

test('fournisseur en ligne limité à une requête à la fois (Ollama Cloud gratuit) : occupé, il passe la main au suivant sans attendre', async (t) => {
  const cloud = await fakeProvider(async (_req, res) => {
    await new Promise((resolve) => setTimeout(resolve, 150));
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(completion('cloud'));
  });
  const next = await fakeProvider(ok('suivant'));
  const router = await startRouter({
    port: 0,
    config: {
      fournisseurs: {
        cloud: { nom: 'Ollama Cloud', url: cloud.url, cles: ['CLE_CLOUD'], simultanes: 1 },
        next: { nom: 'Suivant', url: next.url, cles: ['CLE_NEXT'] },
      },
      classes: { cerveau: [{ fournisseur: 'cloud', modele: 'gpt-oss:120b' }, { fournisseur: 'next', modele: 'm' }] },
    },
    env: { CLE_CLOUD: 'c', CLE_NEXT: 'n' },
  });
  t.after(async () => { await router.close(); await cloud.close(); await next.close(); });
  const responses = await Promise.all([ask(router.port, 'cerveau'), ask(router.port, 'cerveau')]);
  assert.deepEqual(responses.map((response) => response.status), [200, 200]);
  assert.deepEqual(responses.map((response) => response.headers.get('x-aumatly-fournisseur')).sort(), ['cloud', 'next']);
  assert.equal(cloud.maxActive(), 1, 'jamais deux requêtes en même temps : l’offre gratuite le refuserait');
  assert.equal(cloud.calls.length, 1);
});

test('classes, état, jeton et classe inconnue', async (t) => {
  const local = await fakeProvider(ok('locale'));
  const cfg = { fournisseurs: { local: { nom: 'Ollama (ce Mac)', url: local.url, local: true } }, classes: { cerveau: [{ fournisseur: 'local', modele: 'qwen3.5:9b' }], code: [{ fournisseur: 'local', modele: 'qwen3.5:9b' }], rapide: [{ fournisseur: 'local', modele: 'qwen3.5:9b' }] } };
  const router = await startRouter({ port: 0, config: cfg, env: { AUMATLY_ROUTEUR_TOKEN: 'jeton-local' } });
  t.after(async () => { await router.close(); await local.close(); });
  const auth = { authorization: 'Bearer jeton-local' };

  assert.equal((await ask(router.port, 'code')).status, 401, 'jeton exigé quand il est posé');
  assert.equal((await ask(router.port, 'code', {}, { authorization: 'Bearer faux' })).status, 401);
  assert.equal((await ask(router.port, 'code', {}, auth)).status, 200);
  const models = await (await fetch(`http://127.0.0.1:${router.port}/v1/models`, { headers: auth })).json();
  assert.deepEqual(models.data.map((model: { id: string }) => model.id).sort(), ['cerveau', 'code', 'rapide']);
  // Noms montrés dans le portail dev (Open WebUI) à côté des agents.
  assert.deepEqual(models.data.map((model: { id: string, name: string }) => model.name).sort(), ['Modèle direct — cerveau', 'Modèle direct — code', 'Modèle direct — rapide']);
  const unknown = await ask(router.port, 'inexistant', {}, auth);
  assert.equal(unknown.status, 404);
  assert.match((await unknown.json()).error.message, /inexistant/);
  assert.equal((await fetch(`http://127.0.0.1:${router.port}/sante`)).status, 401);
  assert.equal((await fetch(`http://127.0.0.1:${router.port}/sante`, { headers: auth })).status, 200);
});

test('modèle local pas encore prêt (téléchargement en cours) : le suivant répond, et il est réessayé au bout de 30 secondes', async (t) => {
  const local = await fakeProvider((_req, res, body) => {
    if (body.model === 'aumatly-local') {
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'model "aumatly-local" not found, try pulling it first' } }));
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(completion('base'));
  });
  let clock = Date.parse('2026-11-15T10:00:00Z');
  const cfg = { fournisseurs: { local: { nom: 'Ollama (ce Mac)', url: local.url, local: true } }, classes: { code: [{ fournisseur: 'local', modele: 'aumatly-local' }, { fournisseur: 'local', modele: 'qwen3.5:9b' }] } };
  const router = await startRouter({ port: 0, config: cfg, env: {}, now: () => clock });
  t.after(async () => { await router.close(); await local.close(); });
  assert.equal((await ask(router.port, 'code')).status, 200, 'le modèle de base prend le relais');
  assert.deepEqual(local.calls.map((call) => call.model), ['aumatly-local', 'qwen3.5:9b']);
  await ask(router.port, 'code');
  assert.equal(local.calls.filter((call) => call.model === 'aumatly-local').length, 1, 'pas réessayé tout de suite');
  clock += 31_000;
  await ask(router.port, 'code');
  assert.equal(local.calls.filter((call) => call.model === 'aumatly-local').length, 2, 'réessayé au bout de 30 secondes : c’est souvent le seul modèle de l’équipe');
});

test('seul le modèle local compte : sans lui, la réponse dit qu’il n’est pas prêt, jamais qu’il manque une clé', async (t) => {
  // 15 nov. 2026 : le message « Google Gemini : pas de clé ; Groq : pas de clé… » a fait croire au Décisionnaire qu'il
  // fallait des clés d'API, alors que le modèle de l'ordinateur finissait juste de se télécharger.
  const local = await fakeProvider((_req, res) => {
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: { message: 'model not found, try pulling it first' } }));
  });
  let clock = Date.parse('2026-11-15T12:00:00Z');
  const cfg = {
    fournisseurs: {
      gemini: { nom: 'Google Gemini', url: 'https://gemini.invalid/v1', cles: ['AGENTS_GEMINI_API_KEY'] },
      groq: { nom: 'Groq', url: 'https://groq.invalid/v1', cles: ['AGENTS_GROQ_API_KEY'] },
      local: { nom: 'Ollama (ce Mac)', url: local.url, local: true },
    },
    classes: { cerveau: [{ fournisseur: 'gemini', modele: 'g' }, { fournisseur: 'groq', modele: 'q' }, { fournisseur: 'local', modele: 'aumatly-local' }] },
  };
  const router = await startRouter({ port: 0, config: cfg, env: {}, now: () => clock });
  t.after(async () => { await router.close(); await local.close(); });
  for (const essai of ['premier appel', 'pendant les 30 secondes']) {
    const response = await ask(router.port, 'cerveau');
    assert.equal(response.status, 503, essai);
    const message = (await response.json()).error.message as string;
    assert.doesNotMatch(message, /clé/i, `${essai} : un accélérateur facultatif sans clé n’est pas une panne`);
    assert.match(message, /modèle installé sur cet ordinateur/, essai);
    assert.match(message, /pas encore prêt/, essai);
    clock += 5_000;
  }
});

test('AUMATLY_MODELE_LOCAL change le modèle de base, jamais le modèle préparé pour l’équipe', async () => {
  const { appliquerModeleLocal } = await import('../scripts/agents/routeur.mjs');
  const cfg = { fournisseurs: { local: { nom: 'Ollama', url: 'http://127.0.0.1:11434/v1', local: true }, a: { nom: 'A', url: 'https://a', cles: ['A'] } }, classes: { code: [{ fournisseur: 'a', modele: 'm' }, { fournisseur: 'local', modele: 'aumatly-local' }, { fournisseur: 'local', modele: 'qwen3.5:9b' }] } };
  appliquerModeleLocal(cfg, 'qwen3.5:4b');
  assert.deepEqual(cfg.classes.code.map((entry) => entry.modele), ['m', 'aumatly-local', 'qwen3.5:4b']);
});

test('Ollama éteint et rien d’autre : réponse claire, pas d’attente infinie', async (t) => {
  const router = await startRouter({ port: 0, config: { fournisseurs: { local: { nom: 'Ollama (ce Mac)', url: 'http://127.0.0.1:9/v1', local: true } }, classes: { code: [{ fournisseur: 'local', modele: 'qwen3.5:9b' }] } }, env: {} });
  t.after(async () => { await router.close(); });
  const response = await ask(router.port, 'code');
  assert.equal(response.status, 503);
  assert.match((await response.json()).error.message, /Ollama/);
});

test('configuration réelle : chaque classe finit par le modèle local, Claude éteint, aucune clé écrite', async () => {
  const { loadConfig, DEFAULT_CONFIG } = await import('../scripts/agents/routeur.mjs');
  const { readFileSync } = await import('node:fs');
  const cfg = loadConfig(DEFAULT_CONFIG) as { fournisseurs: Record<string, { local?: boolean; actif?: boolean; cles?: string[]; url: string }>; classes: Record<string, { fournisseur: string; modele: string }[]> };
  assert.deepEqual(Object.keys(cfg.classes).sort(), ['cerveau', 'code', 'rapide']);
  for (const [name, chain] of Object.entries(cfg.classes)) {
    for (const entry of chain) assert.ok(cfg.fournisseurs[entry.fournisseur], `${name} : fournisseur ${entry.fournisseur} déclaré`);
    const [prepared, last] = chain.slice(-2);
    assert.equal(cfg.fournisseurs[last!.fournisseur]!.local, true, `${name} : finit par le modèle local`);
    assert.equal(last!.modele, 'qwen3.5:9b', 'modèle local adapté à un Mac de 16 Go');
    assert.deepEqual(prepared, { fournisseur: 'ollama', modele: 'aumatly-local' }, `${name} : le modèle local préparé (grand contexte) passe avant le modèle brut`);
  }
  assert.equal(cfg.fournisseurs.claude!.actif, false, 'Claude reste éteint : y revenir, c’est poser une clé et l’activer');
  for (const [id, provider] of Object.entries(cfg.fournisseurs)) {
    if (provider.local) { assert.match(provider.url, /^http:\/\/127\.0\.0\.1:11434\//); continue; }
    assert.match(provider.url, /^https:\/\//, `${id} : https`);
    assert.match(provider.cles![0]!, /^AGENTS_/, `${id} : la clé propre à l’équipe passe avant la clé générale`);
  }
  assert.doesNotMatch(readFileSync(DEFAULT_CONFIG, 'utf8'), /sk-|AIza|gsk_|"Bearer /, 'aucune clé dans le fichier');
});

test('budget nul : la clé Gemini du produit (facturée) ne sert jamais à l’équipe, OpenRouter seulement en modèles gratuits', async () => {
  const { loadConfig, DEFAULT_CONFIG, keyFor } = await import('../scripts/agents/routeur.mjs');
  const cfg = loadConfig(DEFAULT_CONFIG) as { fournisseurs: Record<string, { local?: boolean; cles?: string[] }>; classes: Record<string, { fournisseur: string; modele: string }[]> };
  for (const [id, provider] of Object.entries(cfg.fournisseurs)) {
    if (provider.local || id === 'openrouter') continue;
    assert.deepEqual(provider.cles!.filter((key) => !key.startsWith('AGENTS_')), [], `${id} : seulement une clé propre à l’équipe`);
  }
  assert.equal(keyFor(cfg.fournisseurs.gemini, { GEMINI_API_KEY: 'cle-du-produit' }), null, 'la clé du produit n’est pas reprise');
  const paid = Object.values(cfg.classes).flat().filter((entry) => entry.fournisseur === 'openrouter' && !entry.modele.endsWith(':free'));
  assert.deepEqual(paid, [], 'OpenRouter : uniquement des modèles « :free », jamais de crédit consommé');
  assert.equal(cfg.fournisseurs.github, undefined, 'GitHub Models est fermé depuis le 30 juillet 2026');
  assert.ok(Object.values(cfg.classes).flat().every((entry) => entry.fournisseur !== 'github'));
  assert.equal((cfg.fournisseurs.cerebras as { actif?: boolean }).actif, false, 'Cerebras exige une carte bancaire : désactivé');
  const cloud = cfg.fournisseurs.ollamacloud as { actif?: boolean } | undefined;
  assert.equal(cloud?.actif, false, 'Ollama Cloud : payant à l’usage depuis novembre 2026 (plus d’offre gratuite), désactivé');
  assert.equal((cfg.fournisseurs.mistral as { actif?: boolean }).actif, false, 'Mistral : l’offre gratuite n’active plus les clés d’API (nov. 2026), désactivé');
  for (const [name, chain] of Object.entries(cfg.classes)) {
    const firstOpenRouter = chain.findIndex((entry) => entry.fournisseur === 'openrouter');
    const firstGroq = chain.findIndex((entry) => entry.fournisseur === 'groq');
    assert.ok(firstGroq >= 0 && (firstOpenRouter === -1 || firstGroq < firstOpenRouter), `${name} : Groq passe avant OpenRouter (50 requêtes par jour)`);
  }
  const discovery = (cfg.fournisseurs.openrouter as { decouverte?: { url: string; outils: boolean; contexteMin: number } }).decouverte;
  assert.equal(discovery?.url, 'https://openrouter.ai/api/v1/models', 'liste des modèles gratuits du moment');
  assert.equal(discovery?.outils, true, 'seulement des modèles qui savent appeler des outils (les agents en ont besoin)');
  assert.ok((discovery?.contexteMin ?? 0) >= 32000);
});

// Catalogue public d'OpenRouter au format réel (/api/v1/models) : gratuits ou non, avec ou sans outils.
const CATALOGUE = { data: [
  { id: 'labo/grand-coder:free', context_length: 262144, pricing: { prompt: '0', completion: '0' }, supported_parameters: ['tools', 'tool_choice'] },
  { id: 'labo/petit-8b:free', context_length: 131072, pricing: { prompt: '0', completion: '0' }, supported_parameters: ['tools'] },
  { id: 'labo/sans-outils:free', context_length: 200000, pricing: { prompt: '0', completion: '0' }, supported_parameters: ['temperature'] },
  { id: 'labo/contexte-court:free', context_length: 8192, pricing: { prompt: '0', completion: '0' }, supported_parameters: ['tools'] },
  { id: 'labo/payant', context_length: 1000000, pricing: { prompt: '0.000001', completion: '0.000002' }, supported_parameters: ['tools'] },
  { id: 'labo/faux-gratuit:free', context_length: 100000, pricing: { prompt: '0.000001', completion: '0' }, supported_parameters: ['tools'] },
] };

function openRouterLike(dead: Set<string>) {
  return fakeProvider((req, res, body) => {
    if (req.method === 'GET') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(CATALOGUE)); return; }
    if (dead.has(String(body.model))) { res.writeHead(404, { 'content-type': 'application/json' }); res.end('{"error":{"message":"No endpoints found"}}'); return; }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(completion(String(body.model)));
  });
}

const decouverteConfig = (url: string, local: string) => ({
  fournisseurs: {
    or: { nom: 'OpenRouter', url, cles: ['CLE_OR'], decouverte: { url: `${url}/models`, outils: true, contexteMin: 32000, max: 6 } },
    local: { nom: 'Ollama (ce Mac)', url: local, local: true, simultanes: 1 },
  },
  classes: {
    code: [{ fournisseur: 'or', modele: 'ancien/disparu:free' }, { fournisseur: 'local', modele: 'aumatly-local' }],
    rapide: [{ fournisseur: 'local', modele: 'aumatly-local' }],
  },
});

test('modèles gratuits du moment découverts : un modèle disparu passe la main au suivant, jamais un payant', async (t) => {
  const openrouter = await openRouterLike(new Set(['ancien/disparu:free']));
  const local = await fakeProvider(ok('local'));
  const router = await startRouter({ port: 0, config: decouverteConfig(openrouter.url, local.url), env: { CLE_OR: 'k' } });
  t.after(async () => { await router.close(); await openrouter.close(); await local.close(); });
  const response = await ask(router.port, 'code');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-aumatly-modele'), 'labo/grand-coder:free', 'le modèle disparu est remplacé par un gratuit du moment');
  const tried = openrouter.calls.map((call) => call.model).filter(Boolean);
  assert.deepEqual(tried, ['ancien/disparu:free', 'labo/grand-coder:free']);
  const discovered = (router.state() as { decouverts: Record<string, string[]> }).decouverts.or;
  assert.deepEqual(discovered, ['labo/grand-coder:free', 'labo/petit-8b:free'], 'gratuits avec outils et grand contexte seulement');
  assert.equal(local.calls.length, 0);
});

test('classe rapide : les petits modèles découverts passent devant ; sans clé, pas de catalogue', async (t) => {
  const openrouter = await openRouterLike(new Set());
  const local = await fakeProvider(ok('local'));
  const router = await startRouter({ port: 0, config: decouverteConfig(openrouter.url, local.url), env: { CLE_OR: 'k' } });
  t.after(async () => { await router.close(); await openrouter.close(); await local.close(); });
  const response = await ask(router.port, 'rapide');
  assert.equal(response.headers.get('x-aumatly-modele'), 'labo/petit-8b:free', 'découverts avant le modèle local, les petits d’abord');

  const sansCle = await startRouter({ port: 0, config: decouverteConfig(openrouter.url, local.url), env: {} });
  t.after(() => sansCle.close());
  const before = openrouter.calls.length;
  assert.equal((await ask(sansCle.port, 'rapide')).headers.get('x-aumatly-fournisseur'), 'local');
  assert.equal(openrouter.calls.length, before, 'aucun appel vers OpenRouter sans clé');
});

test('catalogue injoignable : la chaîne fixe continue de servir', async (t) => {
  const local = await fakeProvider(ok('local'));
  const router = await startRouter({ port: 0, config: decouverteConfig('http://127.0.0.1:9/v1', local.url), env: { CLE_OR: 'k' } });
  t.after(async () => { await router.close(); await local.close(); });
  const response = await ask(router.port, 'code');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-aumatly-fournisseur'), 'local');
});
