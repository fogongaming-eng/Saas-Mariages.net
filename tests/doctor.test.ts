/**
 * Agent de connexion : chaque verdict vient d'une réponse réelle du service (ici simulée), les réparations sont
 * vérifiées, et rien n'est déclaré « opérationnel » sans preuve.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkAi, checkBackups, checkBaseUrl, checkDatabase, checkDiscord, checkGoogle, checkPaperclip, checkSecrets, checkTelegram, checkTemporal, runDoctor } from '../lib/integrations/doctor';
import { temporalConnectionOptions, temporalIsRequired, temporalNamespace } from '../temporal/connection';

type Route = (url: string, init?: RequestInit) => { status?: number; body: unknown } | undefined;
function fakeFetch(...routes: Route[]) {
  const calls: { url: string; method: string; body?: string }[] = [];
  const fn = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, method: init?.method ?? 'GET', body: typeof init?.body === 'string' ? init.body : init?.body?.toString() });
    for (const route of routes) {
      const hit = route(url, init);
      if (hit) return new Response(JSON.stringify(hit.body), { status: hit.status ?? 200 });
    }
    throw new Error(`réseau coupé : ${url}`);
  }) as typeof fetch;
  return Object.assign(fn, { calls });
}

test('secrets manquants : créés et écrits dans .env, jamais affichés', async () => {
  const written: Record<string, string> = {};
  const env: Record<string, string | undefined> = { AUTH_SECRET: 'x'.repeat(40) };
  const check = await checkSecrets({ env, writeEnv: (values) => Object.assign(written, values) });
  assert.equal(check.state, 'operationnelle');
  assert.deepEqual(Object.keys(written).sort(), ['CONNECTOR_SECRET', 'CRON_SECRET']);
  assert.ok(written.CRON_SECRET!.length >= 32);
  assert.ok(!JSON.stringify(check).includes(written.CRON_SECRET!), 'le secret n’apparaît pas dans le bilan');
});

test('secrets manquants en lecture seule : erreur expliquée, rien écrit', async () => {
  const check = await checkSecrets({ env: {} });
  assert.equal(check.state, 'erreur');
  assert.match(check.detail, /AUTH_SECRET/);
});

test('IA vLLM : modèle servi par l’API compatible OpenAI reconnu', async () => {
  const fetchFn = fakeFetch((url) => url.endsWith('/v1/models')
    ? { body: { data: [{ id: 'qwen-local' }] } }
    : undefined);
  const check = await checkAi({ env: { VLLM_MODEL: 'qwen-local', VLLM_BASE_URL: 'http://inference.local:8000' }, fetch: fetchFn });
  assert.equal(check.state, 'operationnelle');
  assert.match(check.detail, /vLLM.*qwen-local/);
});

test('IA Claude : diagnostique la désactivation sans appeler l’API', async () => {
  const fetchFn = fakeFetch();
  const check = await checkAi({
    env: { ANTHROPIC_API_KEY: 'test-key', ANTHROPIC_PRICE_INPUT_CENTS_PER_MTOK: '400', ANTHROPIC_PRICE_OUTPUT_CENTS_PER_MTOK: '2000' },
    fetch: fetchFn,
  });
  assert.equal(check.state, 'action_manuelle');
  assert.equal(fetchFn.calls.length, 0);
});

test('IA non configurée : recommande une clé Gemini, sans activer Claude', async () => {
  const check = await checkAi({ env: {} });
  assert.equal(check.state, 'facultative');
  assert.match(check.todo!, /GEMINI_API_KEY/);
  assert.match(check.todo!, /activation explicite/);
});

test('IA Gemini : vérifiée par un vrai appel ; une clé refusée est signalée avec où la recréer', async () => {
  const ok = (async () => Response.json({ data: [] })) as unknown as typeof fetch;
  const live = await checkAi({ env: { GEMINI_API_KEY: 'k' }, fetch: ok });
  assert.equal(live.state, 'operationnelle');
  assert.match(live.detail, /gemini-2\.5-flash-lite/);
  const refused = (async () => new Response('', { status: 403 })) as unknown as typeof fetch;
  const bad = await checkAi({ env: { GEMINI_API_KEY: 'k' }, fetch: refused });
  assert.equal(bad.state, 'erreur');
  assert.equal(bad.url, 'https://aistudio.google.com/apikey');
});

test('adresse du site : http accepté en local, refusé en ligne', () => {
  assert.equal(checkBaseUrl({ env: { BASE_URL: 'http://localhost:3000' } }).state, 'operationnelle');
  assert.equal(checkBaseUrl({ env: { BASE_URL: 'http://app.aumatly.fr' } }).state, 'erreur');
});

test('base de données : moteur d’Aumatly ou base externe, diagnostic compréhensible', async () => {
  const stopped = await checkDatabase({ env: { POSTGRES_URL: 'postgresql://aumatly:x@127.0.0.1:5433/aumatly' }, pingDatabase: async () => { throw new Error('connect ECONNREFUSED 127.0.0.1:5433'); } });
  assert.equal(stopped.state, 'erreur');
  assert.match(stopped.detail, /moteur PostgreSQL d’Aumatly.*moteur arrêté/);
  assert.match(stopped.todo!, /npm run demarrer/);
  const external = await checkDatabase({ env: { POSTGRES_URL: 'postgres://u:p@db.exemple.fr:5432/db' }, pingDatabase: async () => { throw new Error('getaddrinfo ENOTFOUND db.exemple.fr'); } });
  assert.match(external.detail, /PostgreSQL externe \(db\.exemple\.fr\) : serveur injoignable/);
  const ok = await checkDatabase({ env: { POSTGRES_URL: 'postgresql://aumatly:x@127.0.0.1:5433/aumatly' }, pingDatabase: async () => {} });
  assert.equal(ok.state, 'operationnelle');
});

test('Temporal : configuration TLS/API key partagée par client et worker', () => {
  const options = temporalConnectionOptions({
    TEMPORAL_ADDRESS: 'temporal.example:7233',
    TEMPORAL_API_KEY: 'test-key',
  });
  assert.equal(options.address, 'temporal.example:7233');
  assert.equal(options.tls, true);
  assert.equal(options.apiKey, 'test-key');
  assert.equal(temporalNamespace({ TEMPORAL_NAMESPACE: 'aumatly-prod' }), 'aumatly-prod');
  assert.equal(temporalIsRequired({ TEMPORAL_REQUIRED: 'true' }), true);
});

test('Temporal requis : PGlite ou API indisponible bloquent le mode direct', async () => {
  const missingDatabase = await checkTemporal({ env: { TEMPORAL_REQUIRED: 'true' } });
  assert.equal(missingDatabase.state, 'erreur');
  assert.match(missingDatabase.detail, /POSTGRES_URL/);

  const unavailable = await checkTemporal({
    env: { POSTGRES_URL: 'postgres://db', TEMPORAL_REQUIRED: 'true', TEMPORAL_NAMESPACE: 'prod' },
    pingTemporal: async () => { throw new Error('service unavailable'); },
  });
  assert.equal(unavailable.state, 'erreur');
  assert.match(unavailable.detail, /espace « prod »/);
});

test('Temporal facultatif : API vérifiée, repli manuel explicite si inaccessible', async () => {
  const operational = await checkTemporal({
    env: { POSTGRES_URL: 'postgres://db' },
    pingTemporal: async () => undefined,
  });
  assert.equal(operational.state, 'operationnelle');

  const unavailable = await checkTemporal({
    env: { POSTGRES_URL: 'postgres://db' },
    pingTemporal: async () => { throw new Error('service unavailable'); },
  });
  assert.equal(unavailable.state, 'action_manuelle');
});

test('Paperclip : aucune configuration n’affirme qu’un agent fonctionne', async () => {
  const check = await checkPaperclip({ env: {} });
  assert.equal(check.state, 'requise');
  assert.match(check.todo!, /PAPERCLIP_API_KEY/);
});

test('Paperclip : vérifie la santé, la clé Board et l’entreprise liée', async () => {
  const token = 'pcp_board_test-secret';
  const fetchFn = fakeFetch(
    (url) => url.endsWith('/api/health') ? { body: { status: 'ok' } } : undefined,
    (url, init) => url.endsWith('/api/companies/company-1')
      ? new Headers(init?.headers).get('authorization') === `Bearer ${token}`
        ? { body: { id: 'company-1', name: 'Aumatly' } }
        : { status: 401, body: { error: 'unauthorized' } }
      : undefined,
  );
  const check = await checkPaperclip({
    env: { PAPERCLIP_API_URL: 'http://localhost:3100', PAPERCLIP_API_KEY: token, PAPERCLIP_COMPANY_ID: 'company-1' },
    fetch: fetchFn,
  });
  assert.equal(check.state, 'operationnelle');
  assert.match(check.detail, /Aumatly/);
  assert.ok(!JSON.stringify(check).includes(token));
  assert.equal(fetchFn.calls.length, 2);
});

test('Google non configuré : « connexion requise » avec l’adresse de retour exacte', async () => {
  const check = await checkGoogle({ env: { BASE_URL: 'http://localhost:3000' } });
  assert.equal(check.state, 'requise');
  assert.match(check.todo!, /http:\/\/localhost:3000\/api\/google\/callback/);
});

test('Google : identifiant reconnu ne prétend pas qu’un compte est connecté ; invalid_client = erreur ; mauvaise adresse = action', async () => {
  const env = { GOOGLE_CLIENT_ID: 'id.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 's' };
  const answer = (error: string) => fakeFetch((url) => url.includes('oauth2.googleapis.com/token') ? { status: 400, body: { error } } : undefined);
  const recognized = await checkGoogle({ env, fetch: answer('invalid_grant') });
  assert.equal(recognized.state, 'action_manuelle');
  assert.match(recognized.todo!, /titulaire du compte/);
  assert.equal((await checkGoogle({ env, fetch: answer('invalid_client') })).state, 'erreur');
  assert.equal((await checkGoogle({ env, fetch: answer('redirect_uri_mismatch') })).state, 'action_manuelle');
});

const tgToken = '123456:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

test('Telegram : jeton vérifié, nom du robot enregistré, ancien webhook retiré en local', async () => {
  const written: Record<string, string> = {};
  const fetchFn = fakeFetch((url) => {
    if (url.endsWith('/getMe')) return { body: { ok: true, result: { username: 'AumatlyBot' } } };
    if (url.endsWith('/getMyCommands')) return { body: { ok: true, result: [] } };
    if (url.endsWith('/setMyCommands')) return { body: { ok: true, result: true } };
    if (url.endsWith('/getWebhookInfo')) return { body: { ok: true, result: { url: 'https://ancien.exemple/hook' } } };
    if (url.endsWith('/deleteWebhook')) return { body: { ok: true, result: true } };
    return undefined;
  });
  const check = await checkTelegram({ env: { TELEGRAM_BOT_TOKEN: tgToken, BASE_URL: 'http://localhost:3000' }, fetch: fetchFn, writeEnv: (v) => Object.assign(written, v) });
  assert.equal(check.state, 'operationnelle');
  assert.equal(written.TELEGRAM_BOT_USERNAME, 'AumatlyBot');
  assert.ok(fetchFn.calls.some((c) => c.url.endsWith('/deleteWebhook')));
  assert.ok(check.repaired!.length >= 2);
});

test('Telegram : jeton refusé = erreur, pas de réparation', async () => {
  const fetchFn = fakeFetch((url) => url.endsWith('/getMe') ? { status: 401, body: { ok: false, description: 'Unauthorized' } } : undefined);
  const check = await checkTelegram({ env: { TELEGRAM_BOT_TOKEN: tgToken }, fetch: fetchFn });
  assert.equal(check.state, 'erreur');
  assert.equal(fetchFn.calls.length, 1);
});

test('Discord : adresse de retour absente et non modifiable = action manuelle, jamais « réparé » à tort', async () => {
  const fetchFn = fakeFetch((url, init) => url.endsWith('/applications/@me')
    ? { body: init?.method === 'PATCH' ? {} : { id: '42', name: 'Aumatly', redirect_uris: [] } } : undefined);
  const check = await checkDiscord({ env: { DISCORD_CLIENT_ID: '42', DISCORD_CLIENT_SECRET: 's', DISCORD_BOT_TOKEN: 't', BASE_URL: 'http://localhost:3000' }, fetch: fetchFn });
  assert.equal(check.state, 'action_manuelle');
  assert.match(check.todo!, /api\/discord\/callback/);
});

test('Discord non configuré : le diagnostic oriente vers l’assistant sans exposer les variables serveur', async () => {
  const check = await checkDiscord({ env: {} });
  assert.equal(check.state, 'requise');
  assert.match(check.todo!, /npm run connexions -- --discord/);
  assert.match(check.todo!, /ne redirige pas vers Aumatly/);
  assert.doesNotMatch(`${check.detail} ${check.todo}`, /DISCORD_CLIENT_ID|DISCORD_CLIENT_SECRET|DISCORD_BOT_TOKEN/);
});

test('Discord : jeton d’une autre application = erreur', async () => {
  const fetchFn = fakeFetch((url) => url.endsWith('/applications/@me') ? { body: { id: '99', redirect_uris: [] } } : undefined);
  const check = await checkDiscord({ env: { DISCORD_CLIENT_ID: '42', DISCORD_CLIENT_SECRET: 's', DISCORD_BOT_TOKEN: 't' }, fetch: fetchFn });
  assert.equal(check.state, 'erreur');
});

test('bilan complet sans réseau : chaque connexion a un état, aucune exception', async () => {
  const results = await runDoctor({ env: { AUTH_SECRET: 'a'.repeat(40), CRON_SECRET: 'b'.repeat(40), CONNECTOR_SECRET: 'c'.repeat(40) }, fetch: fakeFetch() });
  assert.deepEqual(results.map((r) => r.id), ['secrets', 'adresse', 'base', 'sauvegardes', 'ia', 'google', 'telegram', 'discord', 'temporal', 'paperclip', 'robot']);
  assert.ok(results.every((r) => r.state && r.detail));
});

test('Temporal pas encore lancé pendant « npm run demarrer » : en attente, pas en panne', async () => {
  const check = await checkTemporal({ env: { POSTGRES_URL: 'postgresql://aumatly:x@127.0.0.1:5433/aumatly', AUMATLY_DEMARRAGE: '1' }, pingTemporal: async () => { throw new Error('connect ECONNREFUSED 127.0.0.1:7233'); } });
  assert.equal(check.state, 'en_attente');
  const later = await checkTemporal({ env: { POSTGRES_URL: 'postgresql://aumatly:x@127.0.0.1:5433/aumatly' }, pingTemporal: async () => { throw new Error('connect ECONNREFUSED 127.0.0.1:7233'); } });
  assert.equal(later.state, 'action_manuelle');
});

test('sauvegardes : vérifiée depuis moins d’un jour = opérationnelle ; trop ancienne ou en échec = erreur', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bilan-sauvegardes-'));
  const env = { POSTGRES_URL: 'postgresql://aumatly:x@127.0.0.1:5433/aumatly', AUMATLY_SAUVEGARDES_DIR: dir };
  const now = new Date('2026-10-26T12:00:00.000Z');
  const journal = (entries: object[]) => writeFileSync(join(dir, 'journal.json'), JSON.stringify(entries));
  const entry = { file: 'f', bytes: 1, tables: 37, rows: 120, verified: true, copied: false };
  try {
    assert.equal(checkBackups({ env }, now).state, 'en_attente', 'première sauvegarde à venir');
    journal([{ ...entry, createdAt: '2026-10-26T09:00:00.000Z' }]);
    const recent = checkBackups({ env }, now);
    assert.equal(recent.state, 'operationnelle');
    assert.match(recent.detail, /il y a 3 h.*37 tables.*120 lignes/);
    assert.match(recent.detail, /aucune copie hors de cet ordinateur/);
    journal([{ ...entry, createdAt: '2026-10-25T08:00:00.000Z' }, { ...entry, createdAt: '2026-10-26T08:00:00.000Z', verified: false, error: 'disque plein' }]);
    const late = checkBackups({ env }, now);
    assert.equal(late.state, 'erreur');
    assert.match(late.detail, /il y a 28 h.*disque plein/);
    assert.match(late.todo!, /npm run sauvegarde/);
    assert.equal(checkBackups({ env: { POSTGRES_URL: 'postgresql://u:p@db.exemple.fr:5432/aumatly' } }, now).state, 'facultative', 'base externe : sauvegardée par son hébergeur');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
