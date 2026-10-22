import test from 'node:test';
import assert from 'node:assert/strict';

const realFetch = globalThis.fetch;
const reply = (body: unknown, ok = true) => (async () => ({ ok, json: async () => body })) as unknown as typeof fetch;

test('sans OLLAMA_MODEL : non configuré', async () => {
  delete process.env.OLLAMA_MODEL;
  const { ollamaChatJson } = await import('../lib/ai/ollama');
  assert.deepEqual(await ollamaChatJson({ system: 's', user: 'u' }), { ok: false, reason: 'not_configured' });
});

test('lit le JSON renvoyé par Ollama, même entouré de ```', async () => {
  process.env.OLLAMA_MODEL = 'qwen';
  const { ollamaChatJson } = await import('../lib/ai/ollama');
  globalThis.fetch = reply({ message: { content: '```json\n{"subject":"Bonjour","body":"Texte","checks":[]}\n```' } });
  const result = await ollamaChatJson({ system: 's', user: 'u' });
  assert.deepEqual(result, { ok: true, data: { subject: 'Bonjour', body: 'Texte', checks: [] } });
  globalThis.fetch = realFetch;
});

test('désactive la réflexion étendue pour Qwen 3 afin de réduire la latence', async () => {
  process.env.OLLAMA_MODEL = 'qwen3:14b';
  const { ollamaChatJson } = await import('../lib/ai/ollama');
  let sent: { think?: boolean; messages: { role: string; content: string }[] } | undefined;
  globalThis.fetch = (async (_input, init) => {
    sent = JSON.parse(String(init?.body)) as typeof sent;
    return { ok: true, json: async () => ({ message: { content: '{"body":"Réponse","checks":[],"plan":[]}' } }) } as Response;
  }) as typeof fetch;
  await ollamaChatJson({ system: 's', user: 'u' });
  assert.equal(sent?.think, false);
  assert.equal(sent?.messages[1]?.content, 'u\n/no_think');
  globalThis.fetch = realFetch;
});

test('texte non JSON : invalide ; erreur HTTP ou réseau : indisponible', async () => {
  process.env.OLLAMA_MODEL = 'qwen';
  const { ollamaChatJson } = await import('../lib/ai/ollama');
  globalThis.fetch = reply({ message: { content: 'pas du json' } });
  assert.deepEqual(await ollamaChatJson({ system: 's', user: 'u' }), { ok: false, reason: 'invalid' });
  globalThis.fetch = reply({}, false);
  assert.deepEqual(await ollamaChatJson({ system: 's', user: 'u' }), { ok: false, reason: 'unavailable' });
  globalThis.fetch = (async () => { throw new Error('refus'); }) as unknown as typeof fetch;
  assert.deepEqual(await ollamaChatJson({ system: 's', user: 'u' }), { ok: false, reason: 'unavailable' });
  globalThis.fetch = realFetch;
});

test('ollamaAvailable reconnaît le modèle installé (avec ou sans tag)', async () => {
  const { ollamaAvailable } = await import('../lib/ai/ollama');
  globalThis.fetch = reply({ models: [{ name: 'qwen-coder-abliterated:latest' }] });
  process.env.OLLAMA_MODEL = 'qwen-coder-abliterated';
  assert.equal(await ollamaAvailable(), true);
  process.env.OLLAMA_MODEL = 'autre-modele';
  assert.equal(await ollamaAvailable(), false);
  globalThis.fetch = realFetch;
});
