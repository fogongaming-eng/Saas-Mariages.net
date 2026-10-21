import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDestination } from '../lib/connector/destinations';
import { CATALOG } from '../lib/connector/catalog';

test('chaque connexion du catalogue est validable', () => {
  for (const entry of CATALOG) assert.equal(checkDestination(entry.kind, {}).ok, entry.fields.every((f) => f.optional) ? true : false, entry.kind);
});
test('ntfy, slack, whatsapp, sms, email : valeurs valides acceptées', () => {
  assert.equal(checkDestination('ntfy', { topic: 'aumatly-camille-7391' }).ok, true);
  assert.equal(checkDestination('slack', { webhookUrl: 'https://hooks.slack.com/services/T0/B0/xyz' }).ok, true);
  assert.deepEqual((checkDestination('whatsapp', { accessToken: 'abcdefghijk', phoneNumberId: '123456789', to: '+33 6 12 34 56 78' }) as { config: Record<string, string> }).config.to, '33612345678');
  assert.equal(checkDestination('sms', { accountSid: 'AC' + 'a'.repeat(30), authToken: 'tokentoken', from: '+15005550006', to: '+33612345678' }).ok, true);
  assert.equal(checkDestination('email', { apiKey: 're_abcdefgh', from: 'Aumatly <onboarding@resend.dev>', to: 'pro@exemple.fr' }).ok, true);
});
test('valeurs invalides refusées avec un message', () => {
  const r = checkDestination('sms', { accountSid: 'xx', authToken: 'tokentoken', from: '+1500', to: '0612345678' });
  assert.equal(r.ok, false);
  assert.equal(checkDestination('ntfy', { topic: 'a b' }).ok, false);
});
