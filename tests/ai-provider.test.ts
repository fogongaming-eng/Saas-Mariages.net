import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { aiJson, aiProvider, GROQ_DEFAULT_MODEL, OPENROUTER_DEFAULT_MODEL, parseJsonReply } from '../lib/ai/provider';

const KEYS = ['OLLAMA_MODEL', 'GROQ_API_KEY', 'GROQ_MODEL', 'OPENROUTER_API_KEY', 'OPENROUTER_MODEL', 'ANTHROPIC_API_KEY'] as const;
const saved = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));
const realFetch = globalThis.fetch;
afterEach(() => {
  for (const key of KEYS) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; }
  globalThis.fetch = realFetch;
});

/** Remplace fetch et garde la dernière requête envoyée. */
function capture(reply: unknown, status = 200) {
  const calls: { url: string; headers: Record<string, string>; body: Record<string, unknown> }[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url: String(url), headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
    return new Response(JSON.stringify(reply), { status, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return calls;
}

test('ordre des fournisseurs : local, puis Groq, OpenRouter et Claude', () => {
  assert.equal(aiProvider({}), null);
  assert.equal(aiProvider({ ANTHROPIC_API_KEY: 'x' }), 'claude');
  assert.equal(aiProvider({ OPENROUTER_API_KEY: 'x', ANTHROPIC_API_KEY: 'x' }), 'openrouter');
  assert.equal(aiProvider({ GROQ_API_KEY: 'x', OPENROUTER_API_KEY: 'x' }), 'groq');
  assert.equal(aiProvider({ OLLAMA_MODEL: 'mistral', GROQ_API_KEY: 'x' }), 'ollama');
});

test('Groq : point d’accès compatible, mode JSON et modèle par défaut', async () => {
  for (const key of KEYS) delete process.env[key];
  process.env.GROQ_API_KEY = 'gsk_test';
  const calls = capture({ choices: [{ message: { content: '{"subject":"Bonjour"}' } }] });
  const result = await aiJson({ system: 'Réponds en JSON', user: 'test' });
  assert.deepEqual(result, { ok: true, data: { subject: 'Bonjour' } });
  assert.equal(calls[0].url, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(calls[0].headers.authorization, 'Bearer gsk_test');
  assert.equal(calls[0].body.model, GROQ_DEFAULT_MODEL);
  assert.deepEqual(calls[0].body.response_format, { type: 'json_object' });
});

test('OpenRouter : seulement des hébergeurs qui ne conservent pas les données', async () => {
  for (const key of KEYS) delete process.env[key];
  process.env.OPENROUTER_API_KEY = 'sk-or-test';
  const calls = capture({ choices: [{ message: { content: '```json\n{"lines":[]}\n```' } }] });
  const result = await aiJson({ system: 'JSON', user: 'test' });
  assert.deepEqual(result, { ok: true, data: { lines: [] } });
  assert.equal(calls[0].body.model, OPENROUTER_DEFAULT_MODEL);
  assert.ok(!String(calls[0].body.model).endsWith(':free'));
  assert.deepEqual(calls[0].body.provider, { data_collection: 'deny' });
});

test('erreur du fournisseur : « indisponible », jamais d’exception', async () => {
  for (const key of KEYS) delete process.env[key];
  process.env.GROQ_API_KEY = 'gsk_test';
  capture({ error: { message: 'rate limit' } }, 429);
  const original = console.error; console.error = () => {};
  try { assert.deepEqual(await aiJson({ system: 'JSON', user: 'test' }), { ok: false, reason: 'unavailable' }); }
  finally { console.error = original; }
});

test('lecture du JSON renvoyé, même entouré de texte', () => {
  assert.deepEqual(parseJsonReply('Voici : {"a": 1} merci'), { a: 1 });
  assert.equal(parseJsonReply('pas de json'), null);
});
