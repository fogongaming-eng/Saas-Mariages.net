import test from 'node:test';
import assert from 'node:assert/strict';
import { createConnectorServer } from '../server.mjs';
import * as telegram from '../adapters/telegram.mjs';

const seen = [];
const fake = { kind: 'fake', send: async (event, config) => { seen.push({ type: event.type, config }); return config.fail ? { ok: false, error: 'refusé' } : { ok: true }; } };
const boom = { kind: 'boom', send: async () => { throw new Error('explosion'); } };

async function withServer(fn) {
  const server = createConnectorServer({ secret: 'top-secret', adapters: [fake, boom, telegram] });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try { await fn(base); } finally { await new Promise((resolve) => server.close(resolve)); }
}
const event = (destinations) => ({ id: 'e1', type: 'lead.created', lead: { coupleName: 'Léa' }, destinations });
const post = (base, body, secret = 'top-secret') => fetch(`${base}/v1/events`, { method: 'POST', headers: { 'content-type': 'application/json', ...(secret ? { 'x-connector-secret': secret } : {}) }, body: typeof body === 'string' ? body : JSON.stringify(body) });

test('health : public, liste les adaptateurs', () => withServer(async (base) => {
  const response = await fetch(`${base}/v1/health`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, adapters: ['fake', 'boom', 'telegram'] });
}));

test('refuse sans secret ou avec un mauvais secret (401)', () => withServer(async (base) => {
  assert.equal((await post(base, event([]), null)).status, 401);
  assert.equal((await post(base, event([]), 'faux')).status, 401);
  assert.equal((await post(base, event([]), 'x'.repeat(500))).status, 401);
}));

test('événement invalide : 400 ; route inconnue : 404', () => withServer(async (base) => {
  assert.equal((await post(base, 'pas du json')).status, 400);
  assert.equal((await post(base, { type: 'lead.created' })).status, 400);
  assert.equal((await fetch(`${base}/autre`)).status, 404);
}));

test('envoie à chaque destination ; un échec ou une exception n’empêche pas les autres', () => withServer(async (base) => {
  const response = await post(base, event([
    { id: 1, kind: 'fake', config: { a: 1 } },
    { id: 2, kind: 'fake', config: { fail: true } },
    { id: 3, kind: 'boom', config: {} },
    { id: 4, kind: 'inconnu', config: {} },
    { id: 5, kind: 'telegram', config: { botToken: 'mauvais', chatId: '1' } },
  ]));
  assert.equal(response.status, 200);
  const { results } = await response.json();
  assert.deepEqual(results.map((item) => [item.id, item.ok]), [[1, true], [2, false], [3, false], [4, false], [5, false]]);
  assert.equal(results[1].error, 'refusé');
  assert.equal(results[2].error, 'explosion');
  assert.equal(results[3].error, 'Type de destination inconnu');
  assert.equal(results[4].error, 'Configuration Telegram invalide');
  assert.equal(seen.length, 2);
}));

test('corps de plus de 1 Mo : refusé (413)', () => withServer(async (base) => {
  const response = await post(base, JSON.stringify({ ...event([]), padding: 'x'.repeat(1_100_000) })).catch(() => null);
  assert.ok(response === null || response.status === 413);
}));

test('telegram : n’inclut jamais le jeton dans l’erreur', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: false, status: 401 });
  const result = await telegram.send({ type: 'lead.created', lead: { coupleName: 'Léa' } }, { botToken: '123456:SECRET-token', chatId: '42' });
  globalThis.fetch = realFetch;
  assert.deepEqual(result, { ok: false, error: 'Telegram a répondu 401' });
});
