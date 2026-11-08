import test from 'node:test';
import assert from 'node:assert/strict';
import { cloudChatJson, cloudCheck, cloudConfig, cloudPriceCents } from '../lib/ai/cloud';
import { costCents } from '../lib/control/runner';

test('fournisseur des données : Gemini si sa clé est là, sinon Grok, sinon rien ; modèle plus fort pour le Drive', () => {
  assert.equal(cloudConfig('data', {}), null);
  const gemini = cloudConfig('data', { GEMINI_API_KEY: 'k', XAI_API_KEY: 'x' })!;
  assert.equal(gemini.name, 'gemini');
  assert.equal(gemini.model, 'gemini-3.5-flash-lite');
  assert.equal(cloudConfig('drive', { GEMINI_API_KEY: 'k' })!.model, 'gemini-3.8-flash');
  assert.equal(cloudConfig('data', { GEMINI_API_KEY: 'k', GEMINI_MODEL: 'gemini-3.1-flash-lite' })!.model, 'gemini-3.1-flash-lite');
  const xai = cloudConfig('data', { XAI_API_KEY: 'x' })!;
  assert.equal(xai.name, 'xai');
  assert.equal(xai.baseUrl, 'https://api.x.ai/v1');
  assert.equal(cloudConfig('data', { GEMINI_API_KEY: '   ' }), null, 'une clé vide ne compte pas');
});

test('appel : API compatible OpenAI, clé en en-tête, JSON lu ; un refus du mode JSON forcé est réessayé sans lui', async () => {
  const calls: { url: string; body: Record<string, unknown>; auth: string | null }[] = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    calls.push({ url, body, auth: new Headers(init.headers).get('authorization') });
    if (body.response_format) return new Response('{"error":"json mode"}', { status: 400 });
    return Response.json({ choices: [{ message: { content: '```json\n{"tasks":[{"title":"Pain"}]}\n```' } }], usage: { prompt_tokens: 1200, completion_tokens: 80 } });
  }) as unknown as typeof fetch;
  const result = await cloudChatJson({ system: 's', user: 'u' }, fetchFn, { GEMINI_API_KEY: 'cle-test' });
  assert.deepEqual(result, { ok: true, data: { tasks: [{ title: 'Pain' }] }, usage: { inputTokens: 1200, outputTokens: 80 } });
  assert.equal(calls.length, 2);
  assert.equal(calls[0]!.url, 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions');
  assert.equal(calls[0]!.auth, 'Bearer cle-test');
  assert.equal(calls[1]!.body.response_format, undefined);
});

test('erreurs : pas de clé, fournisseur injoignable, réponse illisible', async () => {
  assert.deepEqual(await cloudChatJson({ system: 's', user: 'u' }, fetch, {}), { ok: false, reason: 'not_configured' });
  const down = (async () => new Response('down', { status: 503 })) as unknown as typeof fetch;
  assert.deepEqual(await cloudChatJson({ system: 's', user: 'u' }, down, { GEMINI_API_KEY: 'k' }), { ok: false, reason: 'unavailable' });
  const garbage = (async () => Response.json({ choices: [{ message: { content: 'pas du JSON' } }] })) as unknown as typeof fetch;
  assert.deepEqual(await cloudChatJson({ system: 's', user: 'u' }, garbage, { GEMINI_API_KEY: 'k' }), { ok: false, reason: 'invalid' });
  const refused = (async () => new Response('', { status: 401 })) as unknown as typeof fetch;
  assert.equal(await cloudCheck(refused, { GEMINI_API_KEY: 'k' }), 'cle_refusee');
  assert.equal(await cloudCheck(refused, {}), 'absente');
  const listed = (ids: string[]) => (async () => Response.json({ data: ids.map((id) => ({ id })) })) as unknown as typeof fetch;
  assert.equal(await cloudCheck(listed(['models/gemini-3.5-flash-lite', 'models/gemini-3.8-flash']), { GEMINI_API_KEY: 'k' }), 'operationnelle');
  assert.equal(await cloudCheck(listed(['models/gemini-3.8-flash']), { GEMINI_API_KEY: 'k' }), 'modele_absent', 'le modèle d’Aumatly n’est pas ouvert à cette clé');
  assert.equal(await cloudCheck(listed([]), { GEMINI_API_KEY: 'k' }), 'operationnelle', 'sans liste, la clé acceptée suffit');
});

test('coût compté et plafonné comme Claude : prix publics par million de jetons', () => {
  assert.deepEqual(cloudPriceCents('gemini', 'gemini-2.5-flash-lite', {}), { input: 10, output: 40 });
  assert.deepEqual(cloudPriceCents('gemini', 'gemini-3.5-flash-lite', {}), { input: 30, output: 250 });
  assert.deepEqual(cloudPriceCents('gemini', 'gemini-3.1-flash-lite', {}), { input: 25, output: 150 });
  assert.equal(costCents({ provider: 'gemini', model: 'gemini-2.5-flash-lite', inputTokens: 1_000_000, outputTokens: 1_000_000 }, {}), 50);
  assert.equal(costCents({ provider: 'xai', model: 'grok-4-1-fast-non-reasoning', inputTokens: 2_000_000, outputTokens: 0 }, {}), 40);
  assert.equal(costCents({ provider: 'ollama', model: 'qwen3:14b', inputTokens: 5_000_000, outputTokens: 5_000_000 }, {}), 0);
});
