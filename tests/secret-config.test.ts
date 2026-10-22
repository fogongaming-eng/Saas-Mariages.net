import test from 'node:test';
import assert from 'node:assert/strict';
import { protectDestinationConfig, resolveDestinationConfig } from '../lib/connector/secret-config';
import { connectorConfig } from '../lib/google/destination';

const SECRET = 'a'.repeat(64);
const TEAMS_WEBHOOK = 'https://example.webhook.office.com/webhookb2/secret';

test('les champs sensibles des destinations sont chiffrés au repos et déchiffrés pour le connecteur', () => {
  const plain = { webhookUrl: TEAMS_WEBHOOK };
  const saved = protectDestinationConfig('teams', plain, SECRET);

  assert.equal(saved.webhookUrl, undefined);
  assert.ok(saved.secretConfigEnc);
  assert.ok(!JSON.stringify(saved).includes(TEAMS_WEBHOOK));
  assert.deepEqual(connectorConfig('teams', saved, {}, SECRET), { config: plain, broken: false });
});

test('une clé invalide rend le secret illisible et ne retourne pas les valeurs', () => {
  const saved = protectDestinationConfig('teams', { webhookUrl: TEAMS_WEBHOOK }, SECRET);
  assert.deepEqual(resolveDestinationConfig('teams', saved, 'b'.repeat(64)), { config: {}, broken: true });
});

test('les configurations historiques sans enveloppe chiffrée restent compatibles', () => {
  const legacy = { webhookUrl: TEAMS_WEBHOOK };
  assert.deepEqual(resolveDestinationConfig('teams', legacy, SECRET), { config: legacy, broken: false });
});

test('une configuration chiffrée pour un type ne peut pas être utilisée par un autre type', () => {
  const saved = protectDestinationConfig('teams', { webhookUrl: TEAMS_WEBHOOK }, SECRET);
  assert.deepEqual(resolveDestinationConfig('slack', saved, SECRET), { config: {}, broken: true });
});
