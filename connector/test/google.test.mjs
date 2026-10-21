import test from 'node:test';
import assert from 'node:assert/strict';
import * as google from '../adapters/google.mjs';

const base = { clientId: 'id', clientSecret: 'sec', refreshToken: 'rt' };
const event = (type = 'lead.created', lead = {}) => ({
  type, occurredAt: '2026-10-19T09:30:00.000Z', recap: 'Couple : Léa',
  lead: { id: 7, coupleName: 'Léa & Thomas', email: 'l@x.fr', weddingDate: '2027-06-30', location: 'Lyon', guests: 80, budget: 3000, source: 'mariages_net', message: 'Bonjour', ...lead },
  links: { lead: 'https://x/7' },
});
const realFetch = globalThis.fetch;
function mock(handler) {
  const calls = [];
  globalThis.fetch = async (url, options = {}) => { calls.push({ url: String(url), options }); return handler(String(url), options, calls); };
  return calls;
}
const json = (status, body = {}) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const okToken = (url) => (url.includes('oauth2') ? json(200, { access_token: 'AT' }) : json(200));

test('configuration incomplète', async () => {
  assert.deepEqual(await google.send(event(), base), { ok: false, error: 'Configuration Google incomplète' });
  assert.equal((await google.send(event(), {})).ok, false);
});

test('agenda : événement « tentative » sur toute la journée, id stable, lendemain exclusif', async () => {
  const calls = mock(okToken);
  const result = await google.send(event(), { ...base, calendarId: 'primary' });
  globalThis.fetch = realFetch;
  assert.deepEqual(result, { ok: true });
  assert.equal(calls.length, 2);
  assert.match(calls[0].options.body.toString(), /grant_type=refresh_token/);
  assert.match(calls[1].url, /calendars\/primary\/events$/);
  assert.equal(calls[1].options.headers.Authorization, 'Bearer AT');
  const body = JSON.parse(calls[1].options.body);
  assert.equal(body.id, 'nuptialead7');
  assert.deepEqual([body.start, body.end], [{ date: '2027-06-30' }, { date: '2027-07-01' }]);
  assert.equal(body.status, 'tentative');
});

test('agenda : 409 (déjà créé) = succès ; sans date de mariage ou autre type = rien à faire', async () => {
  mock((url) => (url.includes('oauth2') ? json(200, { access_token: 'AT' }) : json(409)));
  assert.deepEqual(await google.send(event(), { ...base, calendarId: 'c' }), { ok: true });
  const calls = mock(okToken);
  assert.deepEqual(await google.send(event('lead.created', { weddingDate: null }), { ...base, calendarId: 'c' }), { ok: true });
  assert.deepEqual(await google.send(event('reply.sent'), { ...base, calendarId: 'c', spreadsheetId: 's' }), { ok: true });
  globalThis.fetch = realFetch;
  assert.equal(calls.length, 0);
});

test('sheets : ajoute une ligne ; docs : insère le récapitulatif en fin de document', async () => {
  const calls = mock(okToken);
  const result = await google.send(event(), { ...base, spreadsheetId: 'SHEET1', sheetName: 'Mes demandes', documentId: 'DOC1' });
  globalThis.fetch = realFetch;
  assert.deepEqual(result, { ok: true });
  const sheet = calls.find((call) => call.url.includes('sheets.googleapis.com'));
  assert.match(sheet.url, /SHEET1\/values\/Mes%20demandes!A%3AK:append\?valueInputOption=USER_ENTERED/);
  const row = JSON.parse(sheet.options.body).values[0];
  assert.deepEqual(row.slice(0, 5), ['2026-10-19T09:30:00.000Z', 'Léa & Thomas', 'l@x.fr', '', '2027-06-30']);
  const doc = calls.find((call) => call.url.includes('docs.googleapis.com'));
  assert.match(doc.url, /documents\/DOC1:batchUpdate$/);
  assert.match(JSON.parse(doc.options.body).requests[0].insertText.text, /Nouvelle demande — Léa & Thomas \(2026-10-19 09:30\)/);
});

test('erreurs : jeton refusé, service en échec, réseau coupé — jamais de secret dans le message', async () => {
  mock(() => json(400));
  assert.deepEqual(await google.send(event(), { ...base, calendarId: 'c' }), { ok: false, error: 'Autorisation Google refusée : relancez la connexion Google' });
  mock((url) => (url.includes('oauth2') ? json(200, { access_token: 'AT' }) : json(403)));
  const failed = await google.send(event(), { ...base, calendarId: 'c', documentId: 'd' });
  assert.deepEqual(failed, { ok: false, error: 'Agenda : Google a répondu 403 ; Docs : Google a répondu 403' });
  globalThis.fetch = async () => { throw new Error('coupé ' + 'sec'); };
  const down = await google.send(event(), { ...base, calendarId: 'c' });
  globalThis.fetch = realFetch;
  assert.equal(down.ok, false);
  assert.doesNotMatch(JSON.stringify(down), /sec|rt/);
});
