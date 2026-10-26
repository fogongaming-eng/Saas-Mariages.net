/**
 * Client Gmail : coupures réseau et refus passagers de Google (429, 5xx) réessayés avec attente, jamais une
 * autorisation retirée (401) ni une erreur définitive ; libellé déjà créé retrouvé au lieu d'échouer.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { GmailApiError, GmailAuthError, accessTokenFor, gmailClient } from '../lib/mailbox/gmail-api';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const socketClosed = () => new TypeError('fetch failed', { cause: Object.assign(new Error('other side closed'), { code: 'UND_ERR_SOCKET' }) });
const noWait = { wait: async () => {} };

/** Faux Gmail : rejoue une suite de réponses (ou d'erreurs) puis répond normalement. */
function scripted(steps: (Response | Error)[], fallback: () => Response) {
  const calls: { method: string; path: string }[] = [];
  const fetchFn = (async (input: string | URL, init?: RequestInit) => {
    calls.push({ method: init?.method ?? 'GET', path: new URL(String(input)).pathname });
    const step = steps.shift();
    if (step instanceof Error) throw step;
    return step ?? fallback();
  }) as typeof fetch;
  return { fetchFn, calls };
}

const message = { id: 'm1', threadId: 't1', payload: { mimeType: 'text/plain', headers: [{ name: 'Subject', value: 'Bonjour' }] } };

test('lecture d’un e-mail : une connexion coupée par Google est réessayée, le message est lu', async () => {
  const { fetchFn, calls } = scripted([socketClosed()], () => json(message));
  const read = await gmailClient('jeton', fetchFn, noWait).get('m1');
  assert.equal(read.subject, 'Bonjour');
  assert.equal(calls.length, 2);
});

test('refus passagers (429, 503) : nouvel essai après une attente croissante', async () => {
  const waits: number[] = [];
  const { fetchFn, calls } = scripted([json({}, 429), json({}, 503)], () => json(message));
  await gmailClient('jeton', fetchFn, { wait: async (ms) => { waits.push(ms); } }).get('m1');
  assert.equal(calls.length, 3);
  assert.equal(waits.length, 2);
  assert.ok(waits[1]! > waits[0]!, 'l’attente augmente à chaque essai');
});

test('panne qui dure : l’erreur remonte après quelques essais, sans boucler', async () => {
  const { fetchFn, calls } = scripted([], () => json({}, 503));
  await assert.rejects(gmailClient('jeton', fetchFn, noWait).get('m1'), (error) => error instanceof GmailApiError && error.status === 503);
  assert.equal(calls.length, 3);
  const cut = scripted([socketClosed(), socketClosed(), socketClosed(), socketClosed()], () => json(message));
  await assert.rejects(gmailClient('jeton', cut.fetchFn, noWait).get('m1'), /fetch failed/);
  assert.equal(cut.calls.length, 3);
});

test('autorisation retirée (401) ou message introuvable (404) : aucune nouvelle tentative', async () => {
  const revoked = scripted([json({}, 401)], () => json(message));
  await assert.rejects(gmailClient('jeton', revoked.fetchFn, noWait).get('m1'), GmailAuthError);
  assert.equal(revoked.calls.length, 1);
  const missing = scripted([json({}, 404)], () => json(message));
  await assert.rejects(gmailClient('jeton', missing.fetchFn, noWait).get('m1'), (error) => error instanceof GmailApiError && error.status === 404);
  assert.equal(missing.calls.length, 1);
});

test('pose d’un libellé réessayée (sans effet en double) ; libellé déjà créé retrouvé au lieu d’échouer', async () => {
  const label = scripted([socketClosed()], () => json({}));
  await gmailClient('jeton', label.fetchFn, noWait).addLabels('m1', ['L1']);
  assert.deepEqual(label.calls.map((c) => c.method), ['POST', 'POST']);

  // Création réussie chez Google mais réponse perdue : le nouvel essai reçoit 409, le libellé existant est repris.
  const create = scripted([socketClosed(), json({ error: { code: 409 } }, 409)], () => json({ labels: [{ id: 'Label_7', name: 'Aumatly/Demande' }] }));
  assert.deepEqual(await gmailClient('jeton', create.fetchFn, noWait).createLabel('Aumatly/Demande'), { id: 'Label_7', name: 'Aumatly/Demande' });
  assert.deepEqual(create.calls.map((c) => c.method), ['POST', 'POST', 'GET']);
});

test('jeton d’accès : coupure ou panne passagère réessayée ; jeton révoqué signalé tout de suite', async () => {
  const credentials = { refreshToken: 'durable', clientId: 'id', clientSecret: 's' };
  const flaky = scripted([socketClosed(), json({}, 503)], () => json({ access_token: 'acces' }));
  assert.equal(await accessTokenFor(credentials, flaky.fetchFn, undefined, noWait), 'acces');
  assert.equal(flaky.calls.length, 3);
  const revoked = scripted([json({ error: 'invalid_grant' }, 400)], () => json({ access_token: 'acces' }));
  await assert.rejects(accessTokenFor(credentials, revoked.fetchFn, undefined, noWait), GmailAuthError);
  assert.equal(revoked.calls.length, 1);
});
