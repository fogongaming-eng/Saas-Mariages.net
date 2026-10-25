import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkEnv } from '../lib/env-check';

const good = { NODE_ENV: 'production', AUTH_SECRET: 'x'.repeat(64), POSTGRES_URL: 'postgres://u:p@h/db', BASE_URL: 'https://app.aumatly.fr', CRON_SECRET: 'c', GOOGLE_CLIENT_ID: 'a', GOOGLE_CLIENT_SECRET: 'b', BREVO_API_KEY: 'k', GROQ_API_KEY: 'g', SUPPORT_EMAIL: 'contact@aumatly.fr' };

test('production complète : aucun problème', () => assert.deepEqual(checkEnv(good), []));
test('production sans base, sans https, secret faible : arrêt', () => {
  const errors = checkEnv({ ...good, POSTGRES_URL: undefined, BASE_URL: 'http://x', AUTH_SECRET: 'court' }).filter((p) => p.level === 'erreur');
  assert.equal(errors.length, 3);
});
test('développement : simple alerte, jamais d’arrêt', () => {
  assert.ok(checkEnv({ NODE_ENV: 'development' }).every((p) => p.level === 'alerte'));
});
test('production sans IA hébergée : alerte seulement (les modèles de réponse suffisent)', () => {
  const problems = checkEnv({ ...good, GROQ_API_KEY: undefined });
  assert.equal(problems.length, 1);
  assert.equal(problems[0].level, 'alerte');
  assert.match(problems[0].message, /GROQ_API_KEY/);
});

test('migrations : une base venant d’une autre version du code est refusée, sans rien modifier', async () => {
  const { checkMigrationHistory } = await import('../lib/db/migration-check');
  assert.deepEqual(checkMigrationHistory([], ['a', 'b']), { ok: true, pending: 2 });
  assert.deepEqual(checkMigrationHistory(['a'], ['a', 'b']), { ok: true, pending: 1 });
  const refused = checkMigrationHistory(['a', 'x', 'y'], ['a', 'b']);
  assert.equal(refused.ok, false);
  assert.equal(!refused.ok && refused.foreign, 2);
});

test('jeton des agents : facultatif, mais jamais trop court', () => {
  assert.deepEqual(checkEnv({ ...good, AGENTS_API_TOKEN: 'a'.repeat(64) }), []);
  const problems = checkEnv({ ...good, AGENTS_API_TOKEN: 'court' });
  assert.equal(problems.length, 1);
  assert.match(problems[0].message, /AGENTS_API_TOKEN/);
});
