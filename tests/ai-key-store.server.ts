import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { localEnvPath, saveGeminiKey } from '@/lib/ai/key-store';

const google = (status: number, ids: string[] = ['models/gemini-3.5-flash-lite']) =>
  (async () => new Response(JSON.stringify({ data: ids.map((id) => ({ id })) }), { status })) as unknown as typeof fetch;

test('clé Gemini collée dans Paramètres › IA : vérifiée chez Google, écrite dans .env, prise en compte sans redémarrer', async (t) => {
  const folder = await mkdtemp(path.join(tmpdir(), 'aumatly-cle-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const envPath = path.join(folder, '.env');
  const original = '# Réglages\nAUTH_SECRET=secret-local\nGEMINI_API_KEY=\n';
  await writeFile(envPath, original, { mode: 0o600 });

  await t.test('une clé refusée, mal copiée ou un hébergement en ligne : rien n’est écrit', async () => {
    const env: Record<string, string | undefined> = {};
    const refused = await saveGeminiKey('AQ.Ab8RN6Lmq_x-Example1234567890', { envPath, fetchFn: google(401), env });
    assert.equal(refused.ok, false);
    assert.match(refused.ok ? '' : refused.error, /refuse cette clé/);
    const pasted = await saveGeminiKey('AQ.Ab8RN6 Lmq\nGEMINI_MODEL=x', { envPath, fetchFn: google(200), env });
    assert.match(pasted.ok ? '' : pasted.error, /ne ressemble pas à une clé/);
    const hosted = await saveGeminiKey('AQ.Ab8RN6Lmq_x-Example1234567890', { envPath: null, fetchFn: google(200), env });
    assert.match(hosted.ok ? '' : hosted.error, /hébergé en ligne/);
    const missing = await saveGeminiKey('AQ.Ab8RN6Lmq_x-Example1234567890', { envPath, fetchFn: google(200, ['models/gemini-3.8-flash']), env });
    assert.match(missing.ok ? '' : missing.error, /modèle d’Aumatly n’est pas ouvert/);
    assert.equal(await readFile(envPath, 'utf8'), original);
    assert.equal(env.GEMINI_API_KEY, undefined);
  });

  await t.test('une bonne clé : la ligne est remplacée, le reste et les droits du fichier sont gardés', async () => {
    const env: Record<string, string | undefined> = {};
    const saved = await saveGeminiKey('  AQ.Ab8RN6Lmq_x-Example1234567890 ', { envPath, fetchFn: google(200), env });
    assert.deepEqual(saved, { ok: true, model: 'gemini-3.5-flash-lite' });
    assert.equal(await readFile(envPath, 'utf8'), '# Réglages\nAUTH_SECRET=secret-local\nGEMINI_API_KEY=AQ.Ab8RN6Lmq_x-Example1234567890\n');
    assert.equal((await stat(envPath)).mode & 0o777, 0o600);
    assert.equal(env.GEMINI_API_KEY, 'AQ.Ab8RN6Lmq_x-Example1234567890', 'pris en compte tout de suite');
  });

  await t.test('pas encore de fichier .env : il est créé, lisible par vous seul', async () => {
    const fresh = path.join(folder, 'nouveau.env');
    const saved = await saveGeminiKey('AQ.Ab8RN6Lmq_x-Example1234567890', { envPath: fresh, fetchFn: google(200), env: {} });
    assert.equal(saved.ok, true);
    assert.equal(await readFile(fresh, 'utf8'), 'GEMINI_API_KEY=AQ.Ab8RN6Lmq_x-Example1234567890\n');
    assert.equal((await stat(fresh)).mode & 0o777, 0o600);
  });

  assert.equal(localEnvPath({ VERCEL: '1' }), null, 'hébergé en ligne : pas de fichier .env à écrire');
  assert.equal(localEnvPath({}), path.join(process.cwd(), '.env'));
});
