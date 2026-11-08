import assert from 'node:assert/strict';
import test from 'node:test';
import { checkGeminiKey, isPlausibleKey, mayManageInstanceKey, upsertEnvLine } from '@/lib/ai/key-format';

test('clé collée : un seul mot, ancienne (AIza…) ou nouvelle forme (AQ.…) ; jamais d’espace ni de retour à la ligne', () => {
  assert.equal(isPlausibleKey('AQ.Ab8RN6Lmq_x-Example1234567890'), true);
  assert.equal(isPlausibleKey('AIzaSyD-Example_1234567890abcdefghij'), true);
  for (const wrong of ['', 'trop-court', 'AQ.Ab8RN6 avec espace 1234567890', 'AQ.Ab8RN6\nGEMINI_MODEL=autre-chose-1234', 'cle="guillemets"1234567890']) {
    assert.equal(isPlausibleKey(wrong), false, `refusée : ${JSON.stringify(wrong)}`);
  }
});

test('.env : la ligne est remplacée (doublons retirés) ou ajoutée, le reste du fichier est gardé tel quel', () => {
  const before = '# Réglages\nAUTH_SECRET=abc\nGEMINI_API_KEY=\nGEMINI_MODEL=\n# fin\n';
  assert.equal(upsertEnvLine(before, 'GEMINI_API_KEY', 'AQ.nouvelle'), '# Réglages\nAUTH_SECRET=abc\nGEMINI_API_KEY=AQ.nouvelle\nGEMINI_MODEL=\n# fin\n');
  assert.equal(upsertEnvLine('A=1\nexport GEMINI_API_KEY=ancienne\nGEMINI_API_KEY=doublon\nB=2', 'GEMINI_API_KEY', 'AQ.n'), 'A=1\nGEMINI_API_KEY=AQ.n\nB=2\n');
  assert.equal(upsertEnvLine('A=1\nB=2\n\n', 'GEMINI_API_KEY', 'AQ.n'), 'A=1\nB=2\nGEMINI_API_KEY=AQ.n\n');
  assert.equal(upsertEnvLine('', 'GEMINI_API_KEY', 'AQ.n'), 'GEMINI_API_KEY=AQ.n\n');
  assert.equal(upsertEnvLine('A=1\r\nB=2\r\n', 'GEMINI_API_KEY', 'AQ.n'), 'A=1\nB=2\nGEMINI_API_KEY=AQ.n\n');
  assert.equal(upsertEnvLine('GEMINI_API_KEY_OLD=x\n', 'GEMINI_API_KEY', 'AQ.n'), 'GEMINI_API_KEY_OLD=x\nGEMINI_API_KEY=AQ.n\n', 'un autre nom qui commence pareil n’est pas touché');
});

test('vérification chez Google : clé refusée, modèle absent, Google injoignable, clé bonne', async () => {
  const calls: { url: string; auth: string | null }[] = [];
  const reply = (status: number, body: unknown = {}) => (async (url: string, init: RequestInit) => {
    calls.push({ url, auth: new Headers(init.headers).get('authorization') });
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  assert.equal(await checkGeminiKey('AQ.k', 'gemini-3.5-flash-lite', reply(200, { data: [{ id: 'models/gemini-3.5-flash-lite' }] })), 'ok');
  assert.equal(calls[0]!.url, 'https://generativelanguage.googleapis.com/v1beta/openai/models');
  assert.equal(calls[0]!.auth, 'Bearer AQ.k', 'comme Aumatly l’utilisera ensuite');
  assert.equal(await checkGeminiKey('AQ.k', 'gemini-3.5-flash-lite', reply(401)), 'refusee');
  assert.equal(await checkGeminiKey('AQ.k', 'gemini-3.5-flash-lite', reply(400)), 'refusee');
  assert.equal(await checkGeminiKey('AQ.k', 'gemini-3.5-flash-lite', reply(200, { data: [{ id: 'models/gemini-3.8-flash' }] })), 'modele');
  assert.equal(await checkGeminiKey('AQ.k', 'gemini-3.5-flash-lite', reply(503)), 'injoignable');
  const offline = (async () => { throw new TypeError('fetch failed'); }) as unknown as typeof fetch;
  assert.equal(await checkGeminiKey('AQ.k', 'gemini-3.5-flash-lite', offline), 'injoignable');
});

test('qui règle la clé de l’installation : une adresse fondateur ; sans adresse fondateur, le propriétaire de l’espace', () => {
  assert.equal(mayManageInstanceKey('Axel@Exemple.fr', 'member', ['axel@exemple.fr']), true);
  assert.equal(mayManageInstanceKey('autre@exemple.fr', 'owner', ['axel@exemple.fr']), false, 'une adresse fondateur est définie : elle seule');
  assert.equal(mayManageInstanceKey('axel@exemple.fr', 'owner', []), true, 'Aumatly installé pour soi');
  assert.equal(mayManageInstanceKey('equipe@exemple.fr', 'member', []), false);
});
