import test from 'node:test';
import assert from 'node:assert/strict';
import { localAiProvider } from '../lib/ai/provider';
import { vllmAvailable, vllmChatJson } from '../lib/ai/vllm';

const env = { VLLM_BASE_URL: 'http://inference.local:8000/', VLLM_MODEL: 'qwen-local', VLLM_API_KEY: 'secret-test-key' };
const fakeFetch = (body: unknown, status = 200, calls: { url: string; init?: RequestInit }[] = []) =>
  (async (input: string | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;

test('vLLM JSON : paramètres, authentification, schéma JSON et jetons sont transmis', async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fetchFn = fakeFetch({
    choices: [{ message: { content: '{"categorie":"demande","confiance":0.94}' } }],
    usage: { prompt_tokens: 88, completion_tokens: 15 },
  }, 200, calls);

  const result = await vllmChatJson({ system: 'Consigne', user: 'Message' }, fetchFn, env);
  assert.deepEqual(result, {
    ok: true,
    data: { categorie: 'demande', confiance: 0.94 },
    usage: { inputTokens: 88, outputTokens: 15 },
  });
  assert.equal(calls[0]?.url, 'http://inference.local:8000/v1/chat/completions');
  assert.equal((calls[0]?.init?.headers as Record<string, string>).Authorization, 'Bearer secret-test-key');
  assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)).response_format, { type: 'json_object' });
});

test('vLLM indisponible ou JSON invalide : erreur explicite, aucun brouillon accepté', async () => {
  const invalid = await vllmChatJson({ system: 's', user: 'u' }, fakeFetch({ choices: [{ message: { content: 'not json' } }] }), env);
  assert.deepEqual(invalid, { ok: false, reason: 'invalid' });

  const unavailable = await vllmChatJson({ system: 's', user: 'u' }, fakeFetch({}, 503), env);
  assert.deepEqual(unavailable, { ok: false, reason: 'unavailable' });

  const networkError = await vllmChatJson({ system: 's', user: 'u' }, (async () => { throw new Error('offline'); }) as typeof fetch, env);
  assert.deepEqual(networkError, { ok: false, reason: 'unavailable' });
});

test('vLLM diagnostique le modèle réellement servi et l’adaptateur local respecte la priorité Ollama', async () => {
  const available = await vllmAvailable(fakeFetch({ data: [{ id: 'qwen-local' }] }), env);
  assert.equal(available, true);
  assert.equal(await vllmAvailable(fakeFetch({ data: [{ id: 'other' }] }), env), false);

  const savedVllm = process.env.VLLM_MODEL;
  const savedOllama = process.env.OLLAMA_MODEL;
  try {
    process.env.VLLM_MODEL = 'qwen-local';
    process.env.OLLAMA_MODEL = '';
    assert.equal(localAiProvider()?.name, 'vllm');
    process.env.OLLAMA_MODEL = 'ollama-model';
    assert.equal(localAiProvider()?.name, 'ollama');
  } finally {
    if (savedOllama === undefined) delete process.env.OLLAMA_MODEL;
    else process.env.OLLAMA_MODEL = savedOllama;
    if (savedVllm === undefined) delete process.env.VLLM_MODEL;
    else process.env.VLLM_MODEL = savedVllm;
  }
});
