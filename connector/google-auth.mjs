import { createServer } from 'node:http';
import { URL, URLSearchParams } from 'node:url';
import { randomBytes } from 'node:crypto';
import { execFile } from 'node:child_process';

const clientId = process.argv[2];
const clientSecret = process.argv[3];

if (!clientId || !clientSecret) {
  console.log('Usage : node connector/google-auth.mjs <clientId> <clientSecret>');
  process.exit(1);
}

// Adresses surchargeables uniquement pour les tests automatiques.
const AUTH_URL = process.env.GOOGLE_AUTH_URL || 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = process.env.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token';

const state = randomBytes(16).toString('hex');
const scope = 'https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/documents';
let redirectUri = '';

function finish(code) {
  setTimeout(() => process.exit(code), 100);
}

const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname !== '/callback') {
    res.statusCode = 404;
    res.end('Ressource non trouvée');
    return;
  }
  const error = url.searchParams.get('error');
  if (url.searchParams.get('state') !== state) {
    res.statusCode = 400;
    res.end('État invalide');
    return;
  }
  if (error) {
    res.statusCode = 400;
    res.end(`Erreur : ${error}`);
    console.log(`Google a refusé l'autorisation (${error}).`);
    finish(1);
    return;
  }

  fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code: url.searchParams.get('code') || '',
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  })
    .then(response => response.json())
    .then(data => {
      if (data.refresh_token) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<!doctype html><meta charset="utf-8"><p>Connexion Google réussie, vous pouvez fermer cet onglet.</p>');
        console.log('Connexion réussie. Copiez ces trois valeurs dans Aumatly (Automatisations → Google) :');
        console.log(`clientId : ${clientId}`);
        console.log(`clientSecret : ${clientSecret}`);
        console.log(`refreshToken : ${data.refresh_token}`);
        server.close();
        finish(0);
      } else {
        res.statusCode = 500;
        res.end("Erreur lors de l'obtention de l'autorisation");
        console.log("Google n'a pas fourni d'autorisation durable. Vérifiez le clientId et le clientSecret, puis relancez.");
        finish(1);
      }
    })
    .catch(() => {
      res.statusCode = 500;
      res.end('Erreur de connexion à Google');
      console.log('Impossible de joindre Google. Vérifiez votre connexion et relancez.');
      finish(1);
    });
});

server.listen(0, '127.0.0.1', () => {
  redirectUri = `http://127.0.0.1:${server.address().port}/callback`;
  const authUrl = new URL(AUTH_URL);
  authUrl.searchParams.append('client_id', clientId);
  authUrl.searchParams.append('redirect_uri', redirectUri);
  authUrl.searchParams.append('response_type', 'code');
  authUrl.searchParams.append('access_type', 'offline');
  authUrl.searchParams.append('prompt', 'consent');
  authUrl.searchParams.append('state', state);
  authUrl.searchParams.append('scope', scope);
  console.log("Ouvrez ce lien dans votre navigateur, connectez-vous à Google et autorisez l'accès :");
  console.log(authUrl.toString());
  if (!process.env.NUPTIA_NO_OPEN) execFile('open', [authUrl.toString()], () => {});
});

setTimeout(() => {
  console.log('Délai dépassé, relancez la commande.');
  process.exit(1);
}, 300000).unref();
