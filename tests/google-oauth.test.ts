import test from 'node:test';
import assert from 'node:assert/strict';
import { decryptSecret, encryptSecret } from '../lib/google/crypto';
import {
  GOOGLE_SERVICES, SERVICE_KEYS, GoogleOAuthError, buildAuthUrl, createPkce, exchangeCode, grantedServices, googleCredentials,
  parseServices, provisionFiles, redirectUri, revokeToken, signOAuthCookie, verifyOAuthCookie,
} from '../lib/google/oauth';
import { buildGoogleConfig, connectorConfig, googleView, isOAuthGoogle } from '../lib/google/destination';

const SECRET = 'a'.repeat(64);
const idToken = (email: string) => `x.${Buffer.from(JSON.stringify({ email })).toString('base64url')}.y`;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

test('chiffrement : aller-retour, altération et mauvaise clé refusées', () => {
  const token = encryptSecret('1//refresh-token-secret', SECRET);
  assert.ok(!token.includes('refresh-token-secret'));
  assert.equal(decryptSecret(token, SECRET), '1//refresh-token-secret');
  assert.notEqual(encryptSecret('1//refresh-token-secret', SECRET), token, 'vecteur d’initialisation différent à chaque fois');
  assert.equal(decryptSecret(token, 'b'.repeat(64)), null);
  const parts = token.split('.');
  parts[3] = Buffer.from('altéré').toString('base64url');
  assert.equal(decryptSecret(parts.join('.'), SECRET), null);
  assert.equal(decryptSecret('n’importe quoi', SECRET), null);
});

test('adresse d’autorisation : PKCE, accès durable, autorisations minimales, aucun secret', () => {
  const { challenge } = createPkce();
  const url = new URL(buildAuthUrl({ clientId: 'client-123', redirectUri: redirectUri('http://localhost:3000/'), services: ['calendar', 'sheets'], state: 'etat', challenge }));
  assert.equal(url.origin + url.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(url.searchParams.get('redirect_uri'), 'http://localhost:3000/api/google/callback');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(url.searchParams.get('code_challenge'), challenge);
  assert.equal(url.searchParams.get('access_type'), 'offline');
  assert.equal(url.searchParams.get('prompt'), 'consent');
  assert.equal(url.searchParams.get('include_granted_scopes'), 'true');
  assert.equal(url.searchParams.get('state'), 'etat');
  const scopes = url.searchParams.get('scope')!.split(' ');
  assert.deepEqual(scopes, ['openid', 'email', 'https://www.googleapis.com/auth/calendar.events', 'https://www.googleapis.com/auth/drive.file']);
  assert.ok(!url.toString().includes('client_secret'));
  assert.equal(url.searchParams.get('login_hint'), null);
});

test('liaison complète : chaque autorisation une seule fois, jamais plus large que nécessaire', () => {
  const { challenge } = createPkce();
  const url = new URL(buildAuthUrl({ clientId: 'c', redirectUri: 'http://x/cb', services: SERVICE_KEYS, state: 's', challenge, loginHint: 'pro@exemple.fr' }));
  const scopes = url.searchParams.get('scope')!.split(' ');
  assert.deepEqual(scopes, [
    'openid', 'email',
    'https://www.googleapis.com/auth/gmail.readonly',
    'https://www.googleapis.com/auth/gmail.send',
    'https://www.googleapis.com/auth/calendar.events',
    'https://www.googleapis.com/auth/drive.file',
  ]);
  assert.equal(new Set(scopes).size, scopes.length, 'drive.file demandée une seule fois pour le tableur et le journal');
  for (const forbidden of ['https://mail.google.com/', 'https://www.googleapis.com/auth/gmail.modify', 'https://www.googleapis.com/auth/drive', 'https://www.googleapis.com/auth/contacts', 'https://www.googleapis.com/auth/calendar']) {
    assert.ok(!scopes.includes(forbidden), `jamais ${forbidden}`);
  }
  assert.equal(url.searchParams.get('login_hint'), 'pro@exemple.fr');
});

test('PKCE : le défi est l’empreinte SHA-256 du code secret', async () => {
  const { createHash } = await import('node:crypto');
  const { verifier, challenge } = createPkce();
  assert.equal(challenge, createHash('sha256').update(verifier).digest('base64url'));
  assert.notEqual(createPkce().verifier, verifier);
});

test('services : seuls les services connus sont gardés', () => {
  assert.deepEqual(parseServices(['sheets', 'drive', 'calendar', 'sheets']), ['calendar', 'sheets']);
  assert.deepEqual(parseServices(['gmail contacts gmailSend']), ['gmail', 'gmailSend'], 'les contacts ne sont plus proposés');
  assert.deepEqual(parseServices(['calendar docs']), ['calendar', 'docs']);
  assert.deepEqual(parseServices([]), []);
  // Seules les autorisations réellement accordées comptent ; une autorisation plus large (gmail.modify) n'est jamais reconnue.
  assert.deepEqual(grantedServices(`openid email ${GOOGLE_SERVICES.calendar.scope} https://www.googleapis.com/auth/gmail.modify`), ['calendar']);
  assert.deepEqual(grantedServices(`openid ${GOOGLE_SERVICES.gmail.scope}`), ['gmail']);
  // drive.file couvre le tableur et le journal ; les anciennes connexions (spreadsheets, documents) restent reconnues.
  assert.deepEqual(grantedServices('openid https://www.googleapis.com/auth/drive.file'), ['sheets', 'docs']);
  assert.deepEqual(grantedServices('https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/documents'), ['sheets', 'docs']);
});

test('cookie d’état : signé, expirant, lié à la clé du serveur', async () => {
  const payload = { uid: 7, tid: 3, services: ['calendar' as const], nonce: 'n1', verifier: 'v1' };
  const cookie = await signOAuthCookie(payload, SECRET);
  assert.deepEqual(await verifyOAuthCookie(cookie, SECRET), payload);
  assert.equal(await verifyOAuthCookie(cookie, 'b'.repeat(64)), null);
  assert.equal(await verifyOAuthCookie(cookie.slice(0, -3) + 'abc', SECRET), null);
  assert.equal(await verifyOAuthCookie('pas-un-jeton', SECRET), null);
});

test('échange du code : renvoie jeton durable, services et compte ; les erreurs ne divulguent rien', async () => {
  let sent = '';
  const ok = await exchangeCode({ code: 'c', verifier: 'v', clientId: 'id', clientSecret: 'sec', redirectUri: 'http://x/cb' }, async (_url, init) => {
    sent = String(init?.body);
    return json({ access_token: 'acc', refresh_token: 'ref', scope: `openid email ${GOOGLE_SERVICES.calendar.scope}`, id_token: idToken('pro@exemple.fr') });
  });
  assert.deepEqual({ ...ok }, { accessToken: 'acc', refreshToken: 'ref', scope: `openid email ${GOOGLE_SERVICES.calendar.scope}`, email: 'pro@exemple.fr' });
  assert.match(sent, /grant_type=authorization_code/);
  assert.match(sent, /code_verifier=v/);
  await assert.rejects(exchangeCode({ code: 'c', verifier: 'v', clientId: 'id', clientSecret: 'TOP-SECRET', redirectUri: 'x' }, async () => json({ error: 'invalid_grant' }, 400)),
    (error: unknown) => error instanceof GoogleOAuthError && !String(error.message).includes('TOP-SECRET') && error.code === 'exchange_failed');
  await assert.rejects(exchangeCode({ code: 'c', verifier: 'v', clientId: 'id', clientSecret: 's', redirectUri: 'x' }, async () => { throw new Error('réseau'); }), GoogleOAuthError);
  await assert.rejects(exchangeCode({ code: 'c', verifier: 'v', clientId: 'id', clientSecret: 's', redirectUri: 'x' }, async () => json({ nope: true })), GoogleOAuthError);
});

test('révocation : ne lève jamais', async () => {
  assert.equal(await revokeToken('t', async () => json({}, 200)), true);
  assert.equal(await revokeToken('t', async () => json({}, 400)), false);
  assert.equal(await revokeToken('t', async () => { throw new Error('réseau'); }), false);
});

test('fichiers créés : agenda principal, tableur avec en-têtes, document ; réutilise l’existant', async () => {
  const calls: string[] = [];
  const fakeFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const target = String(url);
    calls.push(`${init?.method} ${target.split('?')[0]}`);
    if (target.endsWith('/v4/spreadsheets')) return json({ spreadsheetId: 'SHEET1' });
    if (target.endsWith('/v1/documents')) return json({ documentId: 'DOC1' });
    return json({});
  }) as typeof fetch;
  const made = await provisionFiles('acc', ['calendar', 'sheets', 'docs'], {}, fakeFetch);
  assert.deepEqual(made, { calendarId: 'primary', spreadsheetId: 'SHEET1', documentId: 'DOC1', errors: [] });
  assert.ok(calls.some((call) => call.startsWith('PUT') && call.includes('/values/')), 'ligne d’en-têtes écrite');
  calls.length = 0;
  const reused = await provisionFiles('acc', ['sheets', 'docs'], { spreadsheetId: 'OLD', documentId: 'OLDDOC' }, fakeFetch);
  assert.deepEqual(reused, { spreadsheetId: 'OLD', documentId: 'OLDDOC', errors: [] });
  assert.equal(calls.length, 0, 'rien n’est recréé');
  const failed = await provisionFiles('acc', ['sheets', 'docs'], {}, (async () => json({}, 403)) as typeof fetch);
  assert.deepEqual(failed.errors, ['Sheets', 'Docs']);
});

test('destination : le jeton est chiffré en base, absent de la vue, restitué seulement au connecteur', () => {
  const config = buildGoogleConfig({ email: 'pro@exemple.fr', refreshToken: '1//SECRET-REFRESH', services: ['calendar', 'sheets'], calendarId: 'primary', spreadsheetId: 'S1' }, SECRET);
  assert.ok(isOAuthGoogle('google', config));
  assert.ok(!JSON.stringify(config).includes('SECRET-REFRESH'), 'rien en clair en base');
  const view = googleView(config);
  assert.deepEqual(view, { email: 'pro@exemple.fr', services: ['Agenda', 'Tableur de suivi'], reconnect: false });
  assert.ok(!JSON.stringify(view).includes('SECRET-REFRESH') && !JSON.stringify(view).includes('refreshTokenEnc'));
  assert.equal(googleView({ ...config, reconnect: 'true' }).reconnect, true);

  const env = { GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 'csec' };
  const forConnector = connectorConfig('google', config, env, SECRET);
  assert.equal(forConnector.broken, false);
  assert.deepEqual(forConnector.config, { clientId: 'cid', clientSecret: 'csec', refreshToken: '1//SECRET-REFRESH', calendarId: 'primary', spreadsheetId: 'S1' });
  assert.equal(connectorConfig('google', config, env, 'b'.repeat(64)).broken, true, 'clé changée : à reconnecter');
  assert.equal(connectorConfig('google', config, {}, SECRET).broken, true, 'identifiants Google du serveur absents');
  const legacy = { clientId: 'a', clientSecret: 'b', refreshToken: 'c', calendarId: 'primary' };
  assert.deepEqual(connectorConfig('google', legacy, env, SECRET), { config: legacy, broken: false }, 'anciennes connexions manuelles inchangées');
  assert.deepEqual(connectorConfig('discord', { webhookUrl: 'https://discord.com/api/webhooks/1/a' }, env, SECRET).config, { webhookUrl: 'https://discord.com/api/webhooks/1/a' });
});

test('identifiants Google du serveur : les deux sont requis', () => {
  assert.equal(googleCredentials({ GOOGLE_CLIENT_ID: 'a' }), null);
  assert.equal(googleCredentials({ GOOGLE_CLIENT_ID: ' ', GOOGLE_CLIENT_SECRET: 'b' }), null);
  assert.deepEqual(googleCredentials({ GOOGLE_CLIENT_ID: ' a ', GOOGLE_CLIENT_SECRET: 'b' }), { clientId: 'a', clientSecret: 'b' });
});

test('aucun journal ne contient de jeton ni de secret (code de la liaison Google)', async () => {
  const { readdirSync, readFileSync, statSync } = await import('node:fs');
  const { join } = await import('node:path');
  const files: string[] = [];
  const walk = (dir: string) => { for (const name of readdirSync(dir)) { const path = join(dir, name); if (statSync(path).isDirectory()) walk(path); else if (/\.tsx?$/.test(name)) files.push(path); } };
  walk('lib/google'); walk('app/api/google');
  assert.ok(files.length >= 6);
  for (const file of files) {
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      if (/console\.(log|error|warn|info|debug)/.test(line)) assert.ok(!/token|secret|refresh|password|code\b(?!\))/i.test(line.replace(/error\.code/g, '')), `${file} : ${line.trim()}`);
    }
  }
});
