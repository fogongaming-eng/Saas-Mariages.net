import test from 'node:test';
import assert from 'node:assert/strict';
import * as slack from '../adapters/slack.mjs';
import * as teams from '../adapters/teams.mjs';
import * as ntfy from '../adapters/ntfy.mjs';
import * as whatsapp from '../adapters/whatsapp.mjs';
import * as sms from '../adapters/sms.mjs';
import * as email from '../adapters/email.mjs';

const event = { id: 'e1', type: 'lead.created', occurredAt: '2026-10-19T08:00:00Z', teamName: 'Atelier', lead: { id: 1, coupleName: 'Léa & Thomas', weddingDate: '2027-06-14', location: 'Lyon', url: 'http://localhost:3000/dashboard/leads/1' }, destinations: [] };

async function withFetch(status, fn) {
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init) => { calls.push({ url: String(url), init }); return new Response('{}', { status }); };
  try { return { result: await fn(), calls }; } finally { globalThis.fetch = original; }
}

const cases = [
  ['slack', slack, { webhookUrl: 'https://hooks.slack.com/services/T0/B0/xyz' }, 'hooks.slack.com'],
  ['teams', teams, { webhookUrl: 'https://acme.webhook.office.com/webhookb2/abc' }, 'webhook.office.com'],
  ['ntfy', ntfy, { topic: 'aumatly-secret-123' }, 'ntfy.sh/aumatly-secret-123'],
  ['whatsapp', whatsapp, { accessToken: 'tok', phoneNumberId: '123456789', to: '33612345678' }, 'graph.facebook.com'],
  ['sms', sms, { accountSid: 'AC' + 'a'.repeat(30), authToken: 'tok', from: '+15005550006', to: '+33612345678' }, 'api.twilio.com'],
  ['email', email, { apiKey: 're_x', from: 'Aumatly <no-reply@exemple.fr>', to: 'pro@exemple.fr' }, 'api.resend.com'],
];

for (const [name, adapter, config, host] of cases) {
  test(`${name} : envoi réussi`, async () => {
    assert.equal(adapter.kind, name);
    const { result, calls } = await withFetch(200, () => adapter.send(event, config));
    assert.equal(result.ok, true);
    assert.ok(calls[0].url.includes(host));
  });
  test(`${name} : erreur HTTP sans fuite de secret`, async () => {
    const { result } = await withFetch(401, () => adapter.send(event, config));
    assert.equal(result.ok, false);
    assert.ok(!JSON.stringify(result).includes('tok'));
  });
  test(`${name} : configuration invalide`, async () => {
    const { result, calls } = await withFetch(200, () => adapter.send(event, {}));
    assert.equal(result.ok, false);
    assert.equal(calls.length, 0);
  });
}
