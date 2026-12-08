import test from 'node:test';
import assert from 'node:assert/strict';
import { decryptSecret, encryptSecret } from '../lib/google/crypto';
import {
  GOOGLE_SERVICES, GoogleOAuthError, buildAuthUrl, createPkce, exchangeCode, grantedServices, googleCredentials,
  fetchGoogleIdentity, parseServices, provisionFiles, redirectUri, revokeToken, signGoogleSignInCookie,
  signOAuthCookie, verifyGoogleSignInCookie, verifyOAuthCookie,
} from '../lib/google/oauth';
import { buildGoogleConfig, connectorConfig, googleLinkComplete, googleView, isOAuthGoogle, missingGoogleServices } from '../lib/google/destination';
import { SERVICE_KEYS } from '../lib/google/services';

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

test('adresse d’autorisation : PKCE, accès durable, toutes les applications en une fois, aucun secret', () => {
  // Décision du fondateur (1er nov. 2026) : une seule autorisation relie Gmail, Agenda, Sheets, Docs et Drive.
  const { challenge } = createPkce();
  const url = new URL(buildAuthUrl({ clientId: 'client-123', redirectUri: redirectUri('http://localhost:3000/'), services: [...SERVICE_KEYS], state: 'etat', challenge }));
  assert.equal(url.origin + url.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(url.searchParams.get('redirect_uri'), 'http://localhost:3000/api/google/callback');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(url.searchParams.get('code_challenge'), challenge);
  assert.equal(url.searchParams.get('access_type'), 'offline');
  assert.equal(url.searchParams.get('prompt'), 'consent');
  assert.equal(url.searchParams.get('include_granted_scopes'), 'true');
  assert.equal(url.searchParams.get('state'), 'etat');
  assert.equal(url.searchParams.get('login_hint'), null, 'aucun compte imposé depuis Connexions');
  const scopes = url.searchParams.get('scope')!.split(' ');
  assert.deepEqual(scopes, ['openid', 'email', ...SERVICE_KEYS.map((service) => GOOGLE_SERVICES[service].scope)]);
  assert.ok(!url.toString().includes('client_secret'));
  // Liaison enchaînée juste après « Continuer avec Google » : le compte choisi est repris, Google ne redemande pas lequel.
  const chained = new URL(buildAuthUrl({
    clientId: 'client-123', redirectUri: redirectUri('http://localhost:3000'), services: [...SERVICE_KEYS], state: 'etat', challenge, loginHint: 'pro@exemple.fr',
  }));
  assert.equal(chained.searchParams.get('login_hint'), 'pro@exemple.fr');
  assert.equal(chained.searchParams.get('prompt'), 'consent');
});

test('connexion avec Google : l’identité seule, sans redemander les services déjà accordés', () => {
  // Les services déjà accordés (Gmail, Agenda…) ne sont pas redemandés à chaque connexion : sinon Google affiche
  // l'écran « application non validée » à chaque fois. Gmail passe ensuite par /api/google/start.
  const { challenge } = createPkce();
  const url = new URL(buildAuthUrl({ clientId: 'client-123', redirectUri: redirectUri('http://localhost:3000/'), services: [], state: 'etat', challenge }));
  assert.deepEqual(url.searchParams.get('scope')!.split(' '), ['openid', 'email']);
  assert.equal(url.searchParams.get('include_granted_scopes'), null);
  assert.equal(url.searchParams.get('access_type'), null, 'aucun jeton durable pour une simple connexion');
  assert.equal(url.searchParams.get('prompt'), 'select_account', 'chacun choisit son propre compte Google');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(url.searchParams.get('code_challenge'), challenge);
  assert.equal(url.searchParams.get('state'), 'etat');
});

test('PKCE : le défi est l’empreinte SHA-256 du code secret', async () => {
  const { createHash } = await import('node:crypto');
  const { verifier, challenge } = createPkce();
  assert.equal(challenge, createHash('sha256').update(verifier).digest('base64url'));
  assert.notEqual(createPkce().verifier, verifier);
});

test('services : seuls les services connus sont gardés', () => {
  // Gmail (tri) et Drive font désormais partie des services Google unifiés.
  assert.deepEqual(parseServices(['sheets', 'drive', 'calendar', 'sheets']), ['calendar', 'sheets', 'drive']);
  assert.deepEqual(parseServices(['gmail']), ['gmail']);
  assert.deepEqual(parseServices(['calendar docs']), ['calendar', 'docs']);
  assert.deepEqual(parseServices([]), []);
  assert.deepEqual(grantedServices(`openid email ${GOOGLE_SERVICES.docs.scope} https://www.googleapis.com/auth/gmail.readonly`), ['docs']);
  assert.deepEqual(grantedServices(`openid email ${GOOGLE_SERVICES.gmail.scope}`), ['gmail']);
});

test('cookie d’état : signé, expirant, lié à la clé du serveur', async () => {
  const payload = { uid: 7, tid: 3, services: ['gmail' as const], nonce: 'n1', verifier: 'v1', gmailHistory: 'all' as const };
  const cookie = await signOAuthCookie(payload, SECRET);
  assert.deepEqual(await verifyOAuthCookie(cookie, SECRET), payload);
  assert.equal(await verifyOAuthCookie(cookie, 'b'.repeat(64)), null);
  assert.equal(await verifyOAuthCookie(cookie.slice(0, -3) + 'abc', SECRET), null);
  assert.equal(await verifyOAuthCookie('pas-un-jeton', SECRET), null);
});

test('cookie de connexion Google : état signé et borné (la connexion ne demande que l’identité)', async () => {
  const identityOnly = { nonce: 'n', verifier: 'v', services: [], gmailHistory: 'recent' as const };
  assert.deepEqual(await verifyGoogleSignInCookie(await signGoogleSignInCookie(identityOnly, SECRET), SECRET), identityOnly);
  const payload = { nonce: 'nonce', verifier: 'verifier', services: ['gmail' as const], gmailHistory: 'all' as const };
  const cookie = await signGoogleSignInCookie(payload, SECRET);
  assert.deepEqual(await verifyGoogleSignInCookie(cookie, SECRET), payload);
  assert.equal(await verifyGoogleSignInCookie(cookie, 'b'.repeat(64)), null);
  assert.equal(await verifyGoogleSignInCookie(cookie.slice(0, -3) + 'abc', SECRET), null);
  assert.equal(await verifyGoogleSignInCookie('pas-un-jeton', SECRET), null);
});

test('cookie de connexion Google : l’origine du portail unifié voyage signée, et seulement si c’est du texte', async () => {
  const depuisPortail = { nonce: 'n', verifier: 'v', services: [], gmailHistory: 'recent' as const, retour: 'http://localhost:8080' };
  assert.deepEqual(await verifyGoogleSignInCookie(await signGoogleSignInCookie(depuisPortail, SECRET), SECRET), depuisPortail);
  const bizarre = await signGoogleSignInCookie({ nonce: 'n', verifier: 'v', services: [], gmailHistory: 'recent', retour: 42 as unknown as string }, SECRET);
  assert.deepEqual(await verifyGoogleSignInCookie(bizarre, SECRET), { nonce: 'n', verifier: 'v', services: [], gmailHistory: 'recent' });
});

test('identité Google : exige une réponse userinfo authentifiée et une adresse vérifiée', async () => {
  const identity = await fetchGoogleIdentity('access-token', async (url, init) => {
    assert.equal(String(url), 'https://openidconnect.googleapis.com/v1/userinfo');
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer access-token');
    return json({ sub: 'google-subject', email: 'PRO@EXEMPLE.FR', email_verified: true });
  });
  assert.deepEqual(identity, { subject: 'google-subject', email: 'pro@exemple.fr', emailVerified: true });
  await assert.rejects(
    fetchGoogleIdentity('access-token', async () => json({ sub: 'subject', email: 'pro@exemple.fr', email_verified: false })),
    (error: unknown) => error instanceof GoogleOAuthError && error.code === 'bad_response',
  );
  await assert.rejects(
    fetchGoogleIdentity('access-token', async () => json({}, 401)),
    (error: unknown) => error instanceof GoogleOAuthError && error.code === 'identity_failed',
  );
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
  const fullHistory = buildGoogleConfig({
    email: 'pro@exemple.fr', refreshToken: 'r', services: ['gmail'], gmailHistory: 'all',
  }, SECRET);
  assert.equal(fullHistory.gmailHistory, 'all');
  assert.ok(isOAuthGoogle('google', config));
  assert.ok(!JSON.stringify(config).includes('SECRET-REFRESH'), 'rien en clair en base');
  const view = googleView(config, SECRET);
  assert.deepEqual(view, { email: 'pro@exemple.fr', services: ['Agenda', 'Sheets'], missing: ['Gmail (tri des e-mails)', 'Docs', 'Google Drive'], reconnect: false, complete: false });
  assert.ok(!JSON.stringify(view).includes('SECRET-REFRESH') && !JSON.stringify(view).includes('refreshTokenEnc'));
  assert.equal(googleView({ ...config, reconnect: 'true' }, SECRET).reconnect, true);
  // Clé AUTH_SECRET changée (dossier remplacé, .env perdu) : « À reconnecter » s'affiche tout de suite,
  // au lieu d'un « Connecté » trompeur dont chaque action échoue.
  assert.equal(googleView(config, 'b'.repeat(64)).reconnect, true);
  const { refreshTokenEnc: _dropped, ...withoutToken } = config;
  assert.equal(googleView(withoutToken, SECRET).reconnect, true);

  const env = { GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 'csec' };
  const forConnector = connectorConfig('google', config, env, SECRET);
  assert.equal(forConnector.broken, false);
  // Le tableur Aumatly est tenu à jour par le serveur : le connecteur n'y ajoute plus de ligne (pas de doublon).
  assert.deepEqual(forConnector.config, { clientId: 'cid', clientSecret: 'csec', refreshToken: '1//SECRET-REFRESH', calendarId: 'primary' });
  assert.equal(connectorConfig('google', config, env, 'b'.repeat(64)).broken, true, 'clé changée : à reconnecter');
  assert.equal(connectorConfig('google', config, {}, SECRET).broken, true, 'identifiants Google du serveur absents');
  const legacy = { clientId: 'a', clientSecret: 'b', refreshToken: 'c', calendarId: 'primary' };
  assert.deepEqual(connectorConfig('google', legacy, env, SECRET), { config: legacy, broken: false }, 'anciennes connexions manuelles inchangées');
  assert.deepEqual(connectorConfig('discord', { webhookUrl: 'https://discord.com/api/webhooks/1/a' }, env, SECRET).config, { webhookUrl: 'https://discord.com/api/webhooks/1/a' });
});

test('liaison complète : toutes les applications demandées, jeton lisible, rien à reconnecter', () => {
  const partial = buildGoogleConfig({ email: 'pro@exemple.fr', refreshToken: 'r', services: ['calendar', 'sheets'] }, SECRET);
  // Liaison d'avant « tout en une fois » : Agenda et Sheets seulement, à compléter en un clic.
  assert.equal(googleLinkComplete(partial, SECRET), false);
  assert.deepEqual(missingGoogleServices(partial), ['gmail', 'docs', 'drive']);
  const everything = buildGoogleConfig({ email: 'pro@exemple.fr', refreshToken: 'r', services: [...SERVICE_KEYS], fullConsent: true }, SECRET);
  assert.equal(everything.consent, 'complet');
  assert.equal(googleLinkComplete(everything, SECRET), true);
  assert.equal(googleView(everything, SECRET).complete, true);
  // Tout a été demandé mais le titulaire a décoché Gmail sur l'écran de Google : c'est son choix, la liaison est
  // complète (pas de relance), et « Ajouter Gmail » reste proposé.
  const declined = buildGoogleConfig({ email: 'pro@exemple.fr', refreshToken: 'r', services: ['calendar', 'sheets', 'docs', 'drive'], fullConsent: true }, SECRET);
  assert.equal(googleLinkComplete(declined, SECRET), true);
  assert.deepEqual(googleView(declined, SECRET).missing, ['Gmail (tri des e-mails)']);
  // Ancienne liaison qui a, de fait, tout : complète sans drapeau.
  assert.equal(googleLinkComplete(buildGoogleConfig({ email: 'pro@exemple.fr', refreshToken: 'r', services: [...SERVICE_KEYS] }, SECRET), SECRET), true);
  assert.equal(googleLinkComplete({ ...everything, reconnect: 'true' }, SECRET), false, 'à reconnecter');
  assert.equal(googleLinkComplete(everything, 'b'.repeat(64)), false, 'jeton illisible avec la clé actuelle');
  assert.equal(googleLinkComplete({ clientId: 'a', clientSecret: 'b', refreshToken: 'c' }, SECRET), false, 'ancienne connexion manuelle');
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
