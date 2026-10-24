import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkEnv } from '../lib/env-check';

const good = { NODE_ENV: 'production', AUTH_SECRET: 'x'.repeat(64), POSTGRES_URL: 'postgres://u:p@h/db', BASE_URL: 'https://app.aumatly.fr', CRON_SECRET: 'c', GOOGLE_CLIENT_ID: 'a', GOOGLE_CLIENT_SECRET: 'b', BREVO_API_KEY: 'k' };

test('production complète : aucun problème', () => assert.deepEqual(checkEnv(good), []));
test('production sans base, sans https, secret faible : arrêt', () => {
  const errors = checkEnv({ ...good, POSTGRES_URL: undefined, BASE_URL: 'http://x', AUTH_SECRET: 'court' }).filter((p) => p.level === 'erreur');
  assert.equal(errors.length, 3);
});
test('développement : simple alerte, jamais d’arrêt', () => {
  assert.ok(checkEnv({ NODE_ENV: 'development' }).every((p) => p.level === 'alerte'));
});
