/**
 * Assistant de réglage de l'équipe d'agents : il range les clés dans .env sans rien abîmer, refuse la clé facturée du
 * produit, vérifie chaque clé auprès du service et prépare le formulaire du jeton GitHub. Les services sont ici des
 * réponses HTTP locales : aucune vraie clé dans les tests.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { ecrireValeur, etapes, etapesFacultatives, guider, lireGuide, lireValeurs, masquer, pageJetonGithub, verifierEtape } from '../scripts/agents/configurer-equipe.mjs';

const OPENROUTER = `sk-or-v1-${'a'.repeat(64)}`;
const GEMINI = `AIza${'B'.repeat(35)}`;
const GITHUB = `github_pat_${'C'.repeat(82)}`;
const DEPOT = { proprietaire: 'fogongaming-eng', nom: 'Saas-Mariages.net' };
const step = (cle: string) => [...etapes({ depot: DEPOT }), ...etapesFacultatives()].find((item) => item.cle === cle)!;

function fakeFetch(routes: Record<string, { status: number; body?: unknown; headers?: Record<string, string> }>) {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const impl = async (url: string, init: { headers?: Record<string, string> } = {}) => {
    calls.push({ url, headers: init.headers ?? {} });
    const match = Object.entries(routes).find(([prefix]) => url.startsWith(prefix));
    const { status, body = {}, headers = {} } = match ? match[1] : { status: 404 };
    return new Response(JSON.stringify(body), { status, headers });
  };
  return { impl, calls };
}

test('.env : la clé remplace sa ligne ou s’ajoute à la fin, sans toucher au reste', () => {
  const env = '# Réglages\nGEMINI_API_KEY=cle-du-produit\n# AGENTS_OPENROUTER_API_KEY=ancienne\nAGENTS_OPENROUTER_API_KEY=\nAUTRE=1';
  const updated = ecrireValeur(env, 'AGENTS_OPENROUTER_API_KEY', 'sk-or-$&-x');
  assert.equal(updated, '# Réglages\nGEMINI_API_KEY=cle-du-produit\n# AGENTS_OPENROUTER_API_KEY=ancienne\nAGENTS_OPENROUTER_API_KEY=sk-or-$&-x\nAUTRE=1');
  const added = ecrireValeur(updated, 'AGENTS_GEMINI_API_KEY', GEMINI);
  assert.ok(added.startsWith(updated), 'rien de déplacé ni de perdu');
  assert.ok(added.endsWith(`\nAGENTS_GEMINI_API_KEY=${GEMINI}\n`));
  assert.equal(ecrireValeur(added, 'AGENTS_GEMINI_API_KEY', GEMINI), added, 'réécrire la même valeur ne change rien');
  assert.equal(ecrireValeur('', 'X', '1'), 'X=1\n');
  assert.deepEqual(lireValeurs(added), {
    GEMINI_API_KEY: 'cle-du-produit', AGENTS_OPENROUTER_API_KEY: 'sk-or-$&-x', AUTRE: '1', AGENTS_GEMINI_API_KEY: GEMINI,
  });
});

test('une clé ne s’affiche jamais en entier', () => {
  assert.equal(masquer(OPENROUTER), '…aaaa');
  assert.ok(!masquer(GEMINI).includes(GEMINI.slice(0, 12)));
});

test('le formulaire GitHub arrive prérempli : dépôt du fondateur, un an, droits minimaux', () => {
  const url = new URL(pageJetonGithub(DEPOT));
  assert.equal(url.origin + url.pathname, 'https://github.com/settings/personal-access-tokens/new');
  assert.equal(url.searchParams.get('target_name'), 'fogongaming-eng');
  assert.equal(url.searchParams.get('expires_in'), '366');
  assert.equal(url.searchParams.get('contents'), 'write');
  assert.equal(url.searchParams.get('pull_requests'), 'write');
  assert.equal(url.searchParams.get('user_models'), null, 'GitHub Models est fermé depuis le 30 juillet 2026');
  assert.ok((url.searchParams.get('name') ?? '').length <= 40);
  assert.equal(url.searchParams.get('workflows'), null, 'pas de droit sur les workflows');
});

test('OpenRouter : clé vérifiée auprès du service, quota gratuit du jour annoncé', async () => {
  const { impl, calls } = fakeFetch({ 'https://openrouter.ai/api/v1/key': { status: 200, body: { data: { free_model_daily_requests: { used: 3, limit: 50, remaining: 47 } } } } });
  const result = await verifierEtape(step('AGENTS_OPENROUTER_API_KEY'), OPENROUTER, { env: {}, fetch: impl });
  assert.equal(result.ok, true);
  assert.match(String(result.detail), /47.*50/);
  assert.equal(calls[0]!.headers.authorization, `Bearer ${OPENROUTER}`);
  assert.equal((await verifierEtape(step('AGENTS_OPENROUTER_API_KEY'), 'pas-une-cle', { env: {}, fetch: impl })).ok, false, 'format refusé avant tout appel');
  assert.equal(calls.length, 1);
  const refused = fakeFetch({ 'https://openrouter.ai/api/v1/key': { status: 401 } });
  const bad = await verifierEtape(step('AGENTS_OPENROUTER_API_KEY'), OPENROUTER, { env: {}, fetch: refused.impl });
  assert.equal(bad.ok, false);
  assert.match(String(bad.raison), /refuse/);
});

test('Gemini : la clé facturée du produit est refusée, la clé gratuite vérifiée sans passer dans l’adresse', async () => {
  const { impl, calls } = fakeFetch({ 'https://generativelanguage.googleapis.com/': { status: 200, body: { models: [] } } });
  const product = await verifierEtape(step('AGENTS_GEMINI_API_KEY'), GEMINI, { env: { GEMINI_API_KEY: GEMINI }, fetch: impl });
  assert.equal(product.ok, false);
  assert.match(String(product.raison), /produit.*factur/i);
  assert.equal(calls.length, 0, 'refusée avant tout appel');
  const free = await verifierEtape(step('AGENTS_GEMINI_API_KEY'), GEMINI, { env: { GEMINI_API_KEY: `AIza${'Z'.repeat(35)}` }, fetch: impl });
  assert.equal(free.ok, true);
  assert.equal(calls[0]!.headers['x-goog-api-key'], GEMINI);
  assert.ok(!calls[0]!.url.includes(GEMINI), 'jamais dans l’adresse');
});

test('GitHub : accès au dépôt vérifié et échéance annoncée, sans autre appel', async () => {
  const { impl, calls } = fakeFetch({
    'https://api.github.com/repos/fogongaming-eng/Saas-Mariages.net': { status: 200, body: {}, headers: { 'github-authentication-token-expiration': '2027-11-16 10:00:00 UTC' } },
  });
  const result = await verifierEtape(step('AGENTS_GITHUB_TOKEN'), GITHUB, { env: {}, fetch: impl });
  assert.equal(result.ok, true);
  assert.match(String(result.detail), /2027/);
  assert.deepEqual(result.aussi, {});
  assert.deepEqual(calls.map((call) => call.url), ['https://api.github.com/repos/fogongaming-eng/Saas-Mariages.net']);

  const blind = fakeFetch({ 'https://api.github.com/repos/': { status: 404 } });
  const missing = await verifierEtape(step('AGENTS_GITHUB_TOKEN'), GITHUB, { env: {}, fetch: blind.impl });
  assert.equal(missing.ok, false);
  assert.match(String(missing.raison), /Only select repositories/);
});

test('sans payer OpenRouter : Gemini, Ollama Cloud, Groq et Mistral de base, OpenRouter en option', () => {
  assert.deepEqual(etapes({ depot: DEPOT }).map((item) => item.cle), [
    'AGENTS_GEMINI_API_KEY', 'AGENTS_OLLAMA_API_KEY', 'AGENTS_GROQ_API_KEY', 'AGENTS_MISTRAL_API_KEY', 'AGENTS_GITHUB_TOKEN',
  ]);
  assert.deepEqual(etapesFacultatives().map((item) => item.cle), ['AGENTS_OPENROUTER_API_KEY']);
});

test('Groq et Mistral : gratuits sans carte, vérifiés auprès du service', async () => {
  const { impl, calls } = fakeFetch({ 'https://api.groq.com/openai/v1/models': { status: 200 }, 'https://api.mistral.ai/v1/models': { status: 200 } });
  const groq = `gsk_${'D'.repeat(52)}`;
  const mistral = 'E'.repeat(32);
  assert.equal((await verifierEtape(step('AGENTS_GROQ_API_KEY'), groq, { env: {}, fetch: impl })).ok, true);
  assert.equal((await verifierEtape(step('AGENTS_MISTRAL_API_KEY'), mistral, { env: {}, fetch: impl })).ok, true);
  assert.deepEqual(calls.map((call) => [call.url, call.headers.authorization]), [
    ['https://api.groq.com/openai/v1/models', `Bearer ${groq}`],
    ['https://api.mistral.ai/v1/models', `Bearer ${mistral}`],
  ]);
  assert.equal((await verifierEtape(step('AGENTS_GROQ_API_KEY'), mistral, { env: {}, fetch: impl })).ok, false, 'une clé Mistral n’est pas une clé Groq');
});

test('Ollama Cloud : la clé est essayée sur l’adresse que l’équipe utilisera, avec un appel minuscule', async () => {
  const requests: { url: string; body: string; authorization?: string }[] = [];
  const impl = async (url: string, init: { headers?: Record<string, string>; body?: string } = {}) => {
    requests.push({ url, body: String(init.body ?? ''), authorization: init.headers?.authorization });
    return new Response('{}', { status: url === 'https://ollama.com/v1/chat/completions' ? 200 : 404 });
  };
  const key = `${'f'.repeat(32)}.${'G'.repeat(24)}`;
  const result = await verifierEtape(step('AGENTS_OLLAMA_API_KEY'), key, { env: {}, fetch: impl });
  assert.equal(result.ok, true);
  assert.equal(requests[0]!.url, 'https://ollama.com/v1/chat/completions');
  assert.equal(requests[0]!.authorization, `Bearer ${key}`);
  assert.equal(JSON.parse(requests[0]!.body).max_tokens, 1, 'un seul mot demandé : le quota gratuit est préservé');
  const refused = async () => new Response('{"error":"unauthorized"}', { status: 401 });
  assert.equal((await verifierEtape(step('AGENTS_OLLAMA_API_KEY'), key, { env: {}, fetch: refused })).ok, false);
});

// ── Mode guidé : Claude crée les clés dans le navigateur de l'application Claude, le fondateur clique « Copier » ──────

function scenario(guides: (string | null)[], copies: string[]) {
  let tour = 0;
  const appels: string[] = [];
  const ranges: Record<string, string>[] = [];
  const journal: string[] = [];
  const etats: Record<string, string>[] = [];
  let vide = 0;
  const options = {
    etapes: [...etapes({ depot: DEPOT }), ...etapesFacultatives()],
    lireGuide: () => guides[Math.min(tour, guides.length - 1)] ?? null,
    lire: () => copies[Math.min(tour, copies.length - 1)] ?? '',
    vider: () => { vide += 1; },
    enregistrer: (valeurs: Record<string, string>) => { ranges.push(valeurs); },
    lireEnv: () => ({}),
    ecrireEtat: (etat: Record<string, string>) => { etats.push({ ...etat }); },
    log: (ligne: string) => { journal.push(ligne); },
    attendre: async () => { tour += 1; },
    fetch: async (url: string) => { appels.push(url); return new Response('{}', { status: url.includes('groq') ? 200 : 401 }); },
  };
  return { options, appels, ranges, journal, etats, vides: () => vide };
}

test('mode guidé : la clé copiée pour l’étape attendue est vérifiée, rangée et effacée du presse-papiers ; le reste est ignoré sans appel', async () => {
  const groq = `gsk_${'D'.repeat(52)}`;
  const s = scenario(
    ['AGENTS_GROQ_API_KEY', 'AGENTS_GROQ_API_KEY', 'AGENTS_GROQ_API_KEY', 'AGENTS_GROQ_API_KEY', 'FIN'],
    ['texte copié avant', 'mon-mot-de-passe-perso', groq, groq, ''],
  );
  const etat = await guider(s.options);
  assert.deepEqual(etat, { AGENTS_GROQ_API_KEY: 'ok' });
  assert.deepEqual(s.appels, ['https://api.groq.com/openai/v1/models'], 'un seul appel, et seulement pour la clé au bon format');
  assert.deepEqual(s.ranges, [{ AGENTS_GROQ_API_KEY: groq }]);
  assert.equal(s.vides(), 1);
  assert.deepEqual(s.etats.at(-1), { AGENTS_GROQ_API_KEY: 'ok' }, 'état lisible par Claude, sans la clé');
  assert.ok(!s.journal.join('\n').includes(groq), 'la clé ne s’affiche jamais');
  assert.ok(!JSON.stringify(s.etats).includes(groq));
});

test('mode guidé : une valeur déjà dans le presse-papiers avant l’étape n’est jamais envoyée', async () => {
  const ancienne = `gsk_${'Z'.repeat(52)}`;
  const s = scenario(['AGENTS_GROQ_API_KEY', 'AGENTS_GROQ_API_KEY', 'FIN'], [ancienne, ancienne, ancienne]);
  assert.deepEqual(await guider(s.options), {});
  assert.deepEqual(s.appels, []);
});

test('mode guidé : une clé refusée est signalée une fois, sans boucle d’appels', async () => {
  const mistral = 'E'.repeat(32);
  const s = scenario(
    ['AGENTS_MISTRAL_API_KEY', 'AGENTS_MISTRAL_API_KEY', 'AGENTS_MISTRAL_API_KEY', 'AGENTS_MISTRAL_API_KEY', 'FIN'],
    ['', mistral, mistral, mistral, mistral],
  );
  const etat = await guider(s.options);
  assert.match(String(etat.AGENTS_MISTRAL_API_KEY), /^refusée/);
  assert.equal(s.appels.length, 1);
  assert.deepEqual(s.ranges, []);
  assert.equal(s.vides(), 0);
});

test('mode guidé : fichier de guidage absent ou oublié depuis plus de 3 h → assistant normal', async () => {
  const { mkdtempSync, writeFileSync, utimesSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dossier = mkdtempSync(join(tmpdir(), 'guide-'));
  const fichier = join(dossier, 'assistant-guide');
  assert.equal(lireGuide({ fichier }), null);
  writeFileSync(fichier, 'AGENTS_GEMINI_API_KEY\n');
  assert.equal(lireGuide({ fichier }), 'AGENTS_GEMINI_API_KEY');
  const vieux = (Date.now() - 4 * 3600_000) / 1000;
  utimesSync(fichier, vieux, vieux);
  assert.equal(lireGuide({ fichier }), null);
});
