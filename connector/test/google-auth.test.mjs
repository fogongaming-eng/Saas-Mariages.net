import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../google-auth.mjs', import.meta.url));

async function run(tokenBody) {
  const seen = [];
  const fake = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => { seen.push(new URLSearchParams(body)); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(tokenBody)); });
  });
  await new Promise((resolve) => fake.listen(0, '127.0.0.1', resolve));
  const child = spawn(process.execPath, [script, 'CID', 'CSECRET'], { env: { ...process.env, NUPTIA_NO_OPEN: '1', GOOGLE_TOKEN_URL: `http://127.0.0.1:${fake.address().port}/token`, GOOGLE_AUTH_URL: 'http://127.0.0.1:1/auth' } });
  let out = '';
  child.stdout.on('data', (chunk) => (out += chunk));
  const url = await new Promise((resolve) => { const timer = setInterval(() => { const match = out.match(/(http:\/\/127\.0\.0\.1:1\/auth\?\S+)/); if (match) { clearInterval(timer); resolve(new URL(match[1])); } }, 20); });
  const redirect = new URL(url.searchParams.get('redirect_uri'));
  const state = url.searchParams.get('state');
  const bad = await fetch(`${redirect.origin}/callback?state=faux&code=x`);
  const good = await fetch(`${redirect.origin}/callback?state=${state}&code=CODE123`);
  const code = await new Promise((resolve) => child.on('exit', resolve));
  fake.close();
  return { url, bad: bad.status, good: good.status, out, code, seen };
}

test('connexion Google : URL d’autorisation correcte, état vérifié, refresh token affiché', async () => {
  const result = await run({ refresh_token: 'RT-xyz', access_token: 'AT' });
  assert.equal(result.url.searchParams.get('access_type'), 'offline');
  assert.equal(result.url.searchParams.get('prompt'), 'consent');
  assert.equal(result.url.searchParams.get('client_id'), 'CID');
  assert.match(result.url.searchParams.get('scope'), /calendar\.events .*spreadsheets .*documents/);
  assert.match(result.url.searchParams.get('redirect_uri'), /^http:\/\/127\.0\.0\.1:\d+\/callback$/);
  assert.equal(result.bad, 400);
  assert.equal(result.good, 200);
  assert.equal(result.code, 0);
  assert.match(result.out, /refreshToken : RT-xyz/);
  assert.equal(result.seen[0].get('code'), 'CODE123');
  assert.equal(result.seen[0].get('redirect_uri'), result.url.searchParams.get('redirect_uri'));
  assert.equal(result.seen[0].get('grant_type'), 'authorization_code');
});

test('connexion Google : sans refresh token → erreur, code de sortie 1', async () => {
  const result = await run({ error: 'invalid_grant' });
  assert.equal(result.code, 1);
  assert.doesNotMatch(result.out, /refreshToken/);
  assert.match(result.out, /autorisation durable/);
});

test('connexion Google : arguments manquants → usage', async () => {
  const child = spawn(process.execPath, [script]);
  let out = '';
  child.stdout.on('data', (chunk) => (out += chunk));
  const code = await new Promise((resolve) => child.on('exit', resolve));
  assert.equal(code, 1);
  assert.match(out, /Usage/);
});
