#!/usr/bin/env node
/**
 * Routeur de modèles de l'équipe d'agents d'Aumatly (décision du fondateur, 14 nov. 2026 : l'équipe sort de
 * l'abonnement Claude et ne doit jamais se retrouver bloquée).
 *
 * Il parle comme l'API OpenAI (`/v1/chat/completions`, `/v1/models`) sur 127.0.0.1. Les agents demandent une classe de
 * modèle — `cerveau`, `code` ou `rapide` — et le routeur essaie, dans l'ordre de `paperclip/routeur.json`, les
 * fournisseurs dont la clé est présente : un fournisseur saturé (limite à la minute, quota du jour, panne, clé
 * refusée) est mis en pause le temps indiqué, et la chaîne finit toujours par le modèle local d'Ollama, servi une
 * requête à la fois pour ne pas écraser l'ordinateur. Une réponse en flux déjà commencée n'est jamais complétée par
 * un autre modèle : elle échoue proprement et l'agent recommence.
 *
 * Aucun contenu de requête n'est écrit nulle part ; l'état gardé (pauses, compteurs du jour) tient dans
 * ~/.aumatly/routeur/etat.json. Aucune dépendance : Node 20 ou plus suffit.
 *
 * Usage : node scripts/agents/routeur.mjs   (port AUMATLY_ROUTEUR_PORT, 4141 par défaut)
 */
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DEFAULT_CONFIG = join(ROOT, 'paperclip', 'routeur.json');
export const DEFAULT_STATE = join(homedir(), '.aumatly', 'routeur', 'etat.json');
const BODY_LIMIT = 50 * 1024 * 1024;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export function loadConfig(path = DEFAULT_CONFIG) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

/** Première clé présente parmi les noms prévus (`AGENTS_…` d'abord, puis la clé générale). */
export function keyFor(provider, env) {
  for (const name of provider.cles ?? []) {
    const value = env[name]?.trim();
    if (value) return value;
  }
  return null;
}

/** Les quotas du jour repartent à minuit (UTC chez la plupart des fournisseurs) : reprise à 0 h 05 UTC. */
export function nextDayUtc(now) {
  const date = new Date(now);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1, 0, 5, 0);
}

function retryAfterMs(header, now) {
  if (!header) return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const at = Date.parse(header);
  return Number.isFinite(at) ? Math.max(0, at - now) : null;
}

const DAILY = /per[-_ ]?day|daily|perday|free-models-per-day/i;

/** File d'attente simple : `max` requêtes à la fois, les suivantes attendent leur tour dans l'ordre. */
class Gate {
  constructor(max) { this.max = max; this.active = 0; this.waiting = []; }
  /** Sans attendre : vrai si une place était libre (et elle est prise). */
  tryAcquire() {
    if (this.active >= this.max) return false;
    this.active += 1;
    return true;
  }
  async acquire() {
    if (this.active < this.max) { this.active += 1; return; }
    await new Promise((resolve) => this.waiting.push(resolve));
  }
  release() {
    const next = this.waiting.shift();
    if (next) next();
    else this.active -= 1;
  }
}

function error(message, type = 'aumatly_routeur') {
  return { error: { message, type } };
}

function sendJson(res, status, body) {
  if (res.headersSent) { res.destroy(); return; }
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > BODY_LIMIT) throw new Error('Requête trop volumineuse pour le routeur.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** Recopie un flux SSE tel quel ; s'il casse en route, la réponse au client casse aussi (jamais de mélange). */
async function pipeStream(stream, res) {
  const reader = stream.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!res.write(value)) await once(res, 'drain');
    }
    res.end();
  } catch (cause) {
    res.destroy(cause instanceof Error ? cause : new Error(String(cause)));
  }
}

function loadState(path) {
  const empty = { pauses: {}, raisons: {}, indisponibles: {}, compteurs: {}, erreurs: {}, catalogues: {} };
  if (!path || !existsSync(path)) return empty;
  try { return { ...empty, ...JSON.parse(readFileSync(path, 'utf8')) }; } catch { return empty; }
}

/**
 * @typedef {{ config?: any, env?: Record<string, string | undefined>, now?: () => number, statePath?: string | null,
 *   fetchImpl?: typeof fetch, cloudTimeoutMs?: number, localTimeoutMs?: number }} RouterOptions
 */

/** @param {RouterOptions} [options] */
export function createRouter({
  config,
  env = process.env,
  now = () => Date.now(),
  statePath = null,
  fetchImpl = globalThis.fetch,
  cloudTimeoutMs = 5 * MINUTE,
  localTimeoutMs = 20 * MINUTE,
} = {}) {
  if (!config?.fournisseurs || !config?.classes) throw new Error('Configuration du routeur incomplète (fournisseurs, classes).');
  const state = loadState(statePath);
  const gates = new Map();
  const recent = new Map();
  const token = env.AUMATLY_ROUTEUR_TOKEN?.trim() || null;

  function save() {
    if (!statePath) return;
    try {
      mkdirSync(dirname(statePath), { recursive: true });
      writeFileSync(statePath, JSON.stringify(state));
    } catch { /* l'état n'est qu'une aide : le routeur continue sans */ }
  }

  function pause(providerId, until, reason) {
    state.pauses[providerId] = Math.max(state.pauses[providerId] ?? 0, until);
    state.raisons[providerId] = reason;
    save();
  }

  function today() { return new Date(now()).toISOString().slice(0, 10); }

  function count(providerId) {
    const day = today();
    if (!state.compteurs[day]) state.compteurs = { [day]: {} };
    state.compteurs[day][providerId] = (state.compteurs[day][providerId] ?? 0) + 1;
    save();
  }

  function overRate(providerId, perMinute, at) {
    const list = (recent.get(providerId) ?? []).filter((time) => at - time < MINUTE);
    recent.set(providerId, list);
    return list.length >= perMinute;
  }

  function gateFor(providerId, provider) {
    const max = provider.simultanes ?? (provider.local ? 1 : 0);
    if (!max) return null;
    if (!gates.has(providerId)) gates.set(providerId, new Gate(max));
    return gates.get(providerId);
  }

  // ── Modèles gratuits du moment ────────────────────────────────────────────────────────────
  // Les listes de modèles gratuits changent toutes les quelques semaines : pour un fournisseur marqué « decouverte »,
  // le routeur lit son catalogue public (gardé 12 h), retient les modèles gratuits qui savent appeler des outils (les
  // agents en ont besoin) avec un grand contexte, et les essaie après les modèles fixes de ce fournisseur.
  const inFlight = new Map();

  function freeToolModel(model, rules) {
    const id = String(model?.id ?? '');
    const pricing = model?.pricing ?? {};
    const free = id.endsWith(':free') && Number(pricing.prompt ?? 1) === 0 && Number(pricing.completion ?? 1) === 0;
    const tools = !rules.outils || (Array.isArray(model?.supported_parameters) && model.supported_parameters.includes('tools'));
    return free && tools && Number(model?.context_length ?? 0) >= (rules.contexteMin ?? 0);
  }

  async function refreshCatalog(providerId, provider) {
    const rules = provider.decouverte;
    try {
      const response = await fetchImpl(rules.url, { headers: { accept: 'application/json', ...(provider.entetes ?? {}) }, signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error(String(response.status));
      const body = await response.json();
      const models = (Array.isArray(body?.data) ? body.data : [])
        .filter((model) => freeToolModel(model, rules))
        .sort((a, b) => Number(b.context_length ?? 0) - Number(a.context_length ?? 0) || String(a.id).localeCompare(String(b.id)))
        .slice(0, rules.max ?? 8)
        .map((model) => String(model.id));
      state.catalogues[providerId] = { maj: now(), modeles: models };
    } catch {
      // Catalogue injoignable : la liste précédente reste, nouvel essai dans 10 minutes.
      state.catalogues[providerId] = { ...(state.catalogues[providerId] ?? { modeles: [] }), essai: now() };
    }
    save();
  }

  async function catalogFor(providerId, provider) {
    const cached = state.catalogues[providerId];
    const fresh = cached?.maj && now() - cached.maj < 12 * HOUR;
    const triedRecently = cached?.essai && now() - cached.essai < 10 * MINUTE;
    if (!fresh && !triedRecently && !inFlight.has(providerId)) {
      inFlight.set(providerId, refreshCatalog(providerId, provider).finally(() => inFlight.delete(providerId)));
    }
    if (!cached?.modeles?.length && inFlight.has(providerId)) await inFlight.get(providerId);
    return state.catalogues[providerId]?.modeles ?? [];
  }

  const SMALL = /(mini|small|lite|flash|nano)|(^|[^a-z0-9.])\d{1,2}(\.\d)?b([^a-z0-9]|$)/i;
  function rank(models, className) {
    const score = (id) => {
      if (className === 'code') return /cod(er|e)/i.test(id) ? 0 : 1;
      if (className === 'rapide') return SMALL.test(id) ? 0 : 1;
      return SMALL.test(id) ? 1 : 0; // cerveau : les grands modèles d'abord
    };
    return [...models].sort((a, b) => score(a) - score(b));
  }

  /** Chaîne d'une classe : modèles fixes, plus les gratuits découverts après ceux du même fournisseur (ou avant le local). */
  async function chainFor(className) {
    const chain = [...config.classes[className]];
    for (const [providerId, provider] of Object.entries(config.fournisseurs)) {
      if (!provider.decouverte || provider.actif === false || !keyFor(provider, env)) continue;
      const known = new Set(chain.filter((entry) => entry.fournisseur === providerId).map((entry) => entry.modele));
      const extra = rank(await catalogFor(providerId, provider), className)
        .filter((modele) => !known.has(modele))
        .map((modele) => ({ fournisseur: providerId, modele }));
      if (!extra.length) continue;
      const last = chain.map((entry) => entry.fournisseur).lastIndexOf(providerId);
      const firstLocal = chain.findIndex((entry) => config.fournisseurs[entry.fournisseur]?.local);
      chain.splice(last >= 0 ? last + 1 : firstLocal >= 0 ? firstLocal : chain.length, 0, ...extra);
    }
    return chain;
  }

  /** Lit les catalogues dès le démarrage, pour que les premières requêtes en profitent. */
  function warmup() {
    return Promise.all(Object.entries(config.fournisseurs)
      .filter(([, provider]) => provider.decouverte && provider.actif !== false && keyFor(provider, env))
      .map(([providerId, provider]) => catalogFor(providerId, provider)));
  }

  function failure(entry, provider, status, retryAfter, text) {
    const reason = classify(entry, provider, status, retryAfter, text);
    // Diagnostic seulement : le statut et la raison, jamais le contenu de la réponse.
    state.erreurs[entry.fournisseur] = { statut: status, raison: reason, modele: entry.modele, a: new Date(now()).toISOString() };
    save();
    return reason;
  }

  function classify(entry, provider, status, retryAfter, text) {
    const at = now();
    if (status === 429) {
      const wait = retryAfterMs(retryAfter, at);
      if (DAILY.test(text) && (wait === null || wait > 10 * MINUTE)) {
        if (provider.quotaParModele) {
          state.indisponibles[`${entry.fournisseur}/${entry.modele}`] = nextDayUtc(at);
          save();
          return 'quota du jour de ce modèle';
        }
        pause(entry.fournisseur, nextDayUtc(at), 'quota du jour');
        return 'quota du jour';
      }
      pause(entry.fournisseur, at + Math.min(wait ?? MINUTE, HOUR), 'limite atteinte');
      return 'limite atteinte';
    }
    if (status === 401 || status === 403) { pause(entry.fournisseur, at + 6 * HOUR, 'clé refusée'); return 'clé refusée'; }
    if (status === 402) { pause(entry.fournisseur, at + 24 * HOUR, 'crédit requis'); return 'crédit requis'; }
    if (status === 404) {
      // Un modèle local manquant est souvent en cours de téléchargement : réessayé vite. En ligne : liste changée.
      state.indisponibles[`${entry.fournisseur}/${entry.modele}`] = at + (provider.local ? 30_000 : 24 * HOUR);
      save();
      return provider.local ? 'modèle local pas encore prêt' : 'modèle introuvable';
    }
    if (status >= 500) { pause(entry.fournisseur, at + 2 * MINUTE, 'panne'); return 'panne'; }
    return `refus ${status}`;
  }

  async function route(res, body) {
    const wanted = String(body.model ?? '').replace(/^aumatly\//, '');
    const chain = Object.hasOwn(config.classes, wanted) ? await chainFor(wanted) : null;
    if (!chain) {
      sendJson(res, 404, error(`Classe de modèle inconnue : « ${wanted || '(vide)'} ». Classes : ${Object.keys(config.classes).join(', ')}.`, 'model_not_found'));
      return;
    }
    const attempts = [];
    let localDown = false;
    let localNotReady = false;
    for (const entry of chain) {
      const provider = config.fournisseurs[entry.fournisseur];
      if (!provider || provider.actif === false) continue;
      const key = keyFor(provider, env);
      // Sans clé, un fournisseur en ligne n'est qu'un accélérateur non réglé : rien à signaler (décision du fondateur :
      // l'équipe pense avec le modèle de l'ordinateur ; parler de « clé manquante » ferait croire à une panne).
      if (!provider.local && !key) continue;
      const at = now();
      if ((state.pauses[entry.fournisseur] ?? 0) > at) { attempts.push(`${provider.nom} : en pause (${state.raisons[entry.fournisseur] ?? 'saturé'})`); continue; }
      if ((state.indisponibles[`${entry.fournisseur}/${entry.modele}`] ?? 0) > at) {
        if (provider.local) localNotReady = true;
        continue;
      }
      if (provider.parMinute && overRate(entry.fournisseur, provider.parMinute, at)) { attempts.push(`${provider.nom} : limite à la minute`); continue; }

      // Le modèle local est le dernier recours : on y attend son tour. Un fournisseur en ligne limité à N requêtes à la
      // fois (Ollama Cloud gratuit : une) passe la main au suivant quand il est occupé, au lieu de faire attendre.
      const gate = gateFor(entry.fournisseur, provider);
      if (gate && provider.local) await gate.acquire();
      else if (gate && !gate.tryAcquire()) { attempts.push(`${provider.nom} : occupé`); continue; }
      try {
        recent.get(entry.fournisseur)?.push(now()) ?? recent.set(entry.fournisseur, [now()]);
        count(entry.fournisseur);
        const outgoing = { ...body, model: entry.modele };
        for (const field of provider.retirer ?? []) delete outgoing[field];
        let upstream;
        try {
          upstream = await fetchImpl(`${provider.url.replace(/\/+$/, '')}/chat/completions`, {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              ...(key ? { authorization: `Bearer ${key}` } : {}),
              ...(provider.entetes ?? {}),
            },
            body: JSON.stringify(outgoing),
            signal: AbortSignal.timeout(provider.local ? localTimeoutMs : cloudTimeoutMs),
          });
        } catch {
          pause(entry.fournisseur, now() + (provider.local ? 30_000 : 2 * MINUTE), 'injoignable');
          attempts.push(`${provider.nom} : injoignable`);
          if (provider.local) localDown = true;
          continue;
        }
        if (upstream.ok) {
          res.setHeader('x-aumatly-fournisseur', entry.fournisseur);
          res.setHeader('x-aumatly-modele', entry.modele);
          if (body.stream && upstream.body) {
            res.writeHead(200, { 'content-type': upstream.headers.get('content-type') ?? 'text/event-stream', 'cache-control': 'no-cache' });
            await pipeStream(upstream.body, res);
          } else {
            const text = await upstream.text();
            res.writeHead(200, { 'content-type': upstream.headers.get('content-type') ?? 'application/json' });
            res.end(text);
          }
          return;
        }
        const text = await upstream.text().catch(() => '');
        const raison = failure(entry, provider, upstream.status, upstream.headers.get('retry-after'), text);
        if (provider.local && upstream.status === 404) localNotReady = true;
        else attempts.push(`${provider.nom} : ${raison}`);
      } finally {
        gate?.release();
      }
    }
    const hint = localDown ? ' Ollama ne répond pas sur cet ordinateur : ouvrez l’application Ollama (ou lancez « ollama serve »).' : '';
    if (localNotReady && !localDown) {
      const autres = attempts.length ? ` (${attempts.join(' ; ')})` : '';
      sendJson(res, 503, error(`Le modèle installé sur cet ordinateur n’est pas encore prêt (téléchargement ou chargement en cours) : réessaie au prochain réveil${autres}.`));
      return;
    }
    sendJson(res, 503, error(`Aucun modèle disponible pour « ${wanted} » pour l’instant (${attempts.join(' ; ') || 'aucun fournisseur actif'}).${hint}`));
  }

  function publicState() {
    const at = now();
    const day = today();
    return {
      ok: true,
      fournisseurs: Object.entries(config.fournisseurs).map(([id, provider]) => ({
        id,
        nom: provider.nom,
        local: Boolean(provider.local),
        actif: provider.actif !== false,
        cle: provider.local ? true : Boolean(keyFor(provider, env)),
        pauseJusqua: (state.pauses[id] ?? 0) > at ? new Date(state.pauses[id]).toISOString() : null,
        raison: (state.pauses[id] ?? 0) > at ? state.raisons[id] ?? null : null,
        requetesAujourdhui: state.compteurs[day]?.[id] ?? 0,
        derniereErreur: state.erreurs[id] ?? null,
      })),
      modelesIndisponibles: Object.entries(state.indisponibles)
        .filter(([, until]) => until > at)
        .map(([model, until]) => ({ modele: model, jusqua: new Date(until).toISOString() })),
      classes: Object.fromEntries(Object.entries(config.classes).map(([name, chain]) => [name, chain.map((entry) => `${entry.fournisseur}/${entry.modele}`)])),
      decouverts: Object.fromEntries(Object.entries(state.catalogues).map(([id, catalog]) => [id, catalog.modeles ?? []])),
    };
  }

  async function handler(req, res) {
    try {
      const url = new URL(req.url ?? '/', 'http://routeur.local');
      if (token && req.headers.authorization !== `Bearer ${token}`) {
        sendJson(res, 401, error('Jeton du routeur manquant ou faux.', 'unauthorized'));
        return;
      }
      if (req.method === 'GET' && url.pathname === '/sante') { sendJson(res, 200, publicState()); return; }
      if (req.method === 'GET' && (url.pathname === '/v1/models' || url.pathname === '/models')) {
        // `name` : le nom montré dans le portail dev (Open WebUI), à côté des agents.
        sendJson(res, 200, { object: 'list', data: Object.keys(config.classes).map((id) => ({ id, object: 'model', owned_by: 'aumatly', name: `Modèle direct — ${id}` })) });
        return;
      }
      if (req.method === 'POST' && (url.pathname === '/v1/chat/completions' || url.pathname === '/chat/completions')) {
        let body;
        try { body = JSON.parse(await readBody(req)); } catch (cause) {
          sendJson(res, 400, error(cause instanceof Error && cause.message.startsWith('Requête') ? cause.message : 'Corps de requête illisible (JSON attendu).', 'invalid_request_error'));
          return;
        }
        await route(res, body);
        return;
      }
      sendJson(res, 404, error('Adresse inconnue du routeur (/v1/chat/completions, /v1/models, /sante).', 'not_found'));
    } catch (cause) {
      if (!res.headersSent) sendJson(res, 500, error(`Erreur du routeur : ${cause instanceof Error ? cause.message : cause}`));
      else res.destroy();
    }
  }

  return { handler, state: publicState, warmup };
}

/** @param {RouterOptions & { port?: number, host?: string }} [options] */
export async function startRouter({ port = Number(process.env.AUMATLY_ROUTEUR_PORT || 4141), host = '127.0.0.1', ...options } = {}) {
  const router = createRouter(options);
  void router.warmup();
  const server = createServer((req, res) => { void router.handler(req, res); });
  await new Promise((resolveListen, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolveListen(undefined));
  });
  const address = server.address();
  return {
    port: typeof address === 'object' && address ? address.port : port,
    state: router.state,
    close: () => new Promise((resolveClose) => { server.closeAllConnections?.(); server.close(() => resolveClose(undefined)); }),
  };
}

/** Lecture minimale de .env (comme le lanceur) quand le routeur est lancé seul : les valeurs ne sont jamais affichées. */
function loadDotEnv(path = join(ROOT, '.env')) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (match && process.env[match[1]] === undefined) process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, '');
  }
}

/** Modèle local préparé par « Démarrer Aumatly » (modèle de base + grand contexte pour les consignes des agents). */
export const MODELE_PREPARE = 'aumatly-local';

/**
 * AUMATLY_MODELE_LOCAL choisit le modèle de base d'Ollama (un plus petit sur un Mac modeste) ; le modèle préparé garde
 * son nom, il est recréé à partir de cette base au lancement.
 */
export function appliquerModeleLocal(config, modele) {
  if (!modele) return config;
  for (const chain of Object.values(config.classes)) {
    for (const entry of chain) {
      if (config.fournisseurs[entry.fournisseur]?.local && entry.modele !== MODELE_PREPARE) entry.modele = modele;
    }
  }
  return config;
}

async function main() {
  loadDotEnv();
  const config = appliquerModeleLocal(loadConfig(process.env.AUMATLY_ROUTEUR_CONFIG || DEFAULT_CONFIG), process.env.AUMATLY_MODELE_LOCAL?.trim());
  const { port, state } = await startRouter({ config, statePath: DEFAULT_STATE });
  const ready = state().fournisseurs.filter((provider) => provider.actif && provider.cle).map((provider) => provider.nom);
  console.log(`Routeur de modèles prêt : http://127.0.0.1:${port}/v1 — ${ready.join(', ')}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((cause) => {
    console.error(`✗ Routeur de modèles : ${cause instanceof Error ? cause.message : cause}`);
    process.exit(1);
  });
}
