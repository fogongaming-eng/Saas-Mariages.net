import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPrivateIPv4, isTrustedOrigin, loopbackRedirect, secureCookies, siteUrl } from '../lib/http/site';
import { messageFor } from '../app/(auth)/auth-messages';

const dev = { NODE_ENV: 'development', BASE_URL: 'http://localhost:3000' };
const prod = { NODE_ENV: 'production', BASE_URL: 'https://app.aumatly.fr' };

test('adresse du site : BASE_URL sans barre finale, localhost par défaut', () => {
  assert.equal(siteUrl({}), 'http://localhost:3000');
  assert.equal(siteUrl({ BASE_URL: ' https://app.aumatly.fr// ' }), 'https://app.aumatly.fr');
  assert.equal(secureCookies(prod), true);
  assert.equal(secureCookies(dev), false, 'cookie Secure refusé par Safari en http://localhost');
});

test('réseaux privés reconnus, rien d’autre', () => {
  for (const ip of ['10.0.2.2', '172.16.0.1', '172.31.255.255', '192.168.1.20']) assert.ok(isPrivateIPv4(ip), ip);
  for (const ip of ['172.32.0.1', '8.8.8.8', '192.169.0.1', '192.168.1.20.evil.com', '256.1.1.1', 'localhost']) assert.ok(!isPrivateIPv4(ip), ip);
});

test('développement : connexion acceptée depuis ce poste, le réseau local et l’émulateur Android', () => {
  for (const origin of ['http://localhost:3000', 'http://localhost:3001', 'http://127.0.0.1:3000', 'http://[::1]:3000', 'http://192.168.1.20:3000', 'http://10.0.2.2:3000', 'http://mac-de-axel.local:3000']) {
    assert.ok(isTrustedOrigin(origin, dev), origin);
  }
  for (const origin of ['https://evil.com', 'http://192.168.1.20.evil.com', 'javascript:alert(1)', 'null', '', null, undefined]) {
    assert.ok(!isTrustedOrigin(origin, dev), String(origin));
  }
});

test('production : seulement l’adresse publique, celles déclarées et ce déploiement Vercel', () => {
  assert.ok(isTrustedOrigin('https://app.aumatly.fr', prod));
  for (const origin of ['http://localhost:3000', 'http://192.168.1.20:3000', 'http://app.aumatly.fr', 'https://evil.com']) {
    assert.ok(!isTrustedOrigin(origin, prod), origin);
  }
  assert.ok(isTrustedOrigin('https://www.aumatly.fr', { ...prod, AUTH_TRUSTED_ORIGINS: 'https://www.aumatly.fr/, https://aumatly.fr' }));
  const vercel = { ...prod, VERCEL_URL: 'aumatly-git-essai-fogon.vercel.app' };
  assert.ok(isTrustedOrigin('https://aumatly-git-essai-fogon.vercel.app', vercel));
  assert.ok(!isTrustedOrigin('http://aumatly-git-essai-fogon.vercel.app', vercel));
});

test('une seule adresse pour ce poste : 127.0.0.1 renvoie vers localhost, port et chemin conservés', () => {
  // Serveur lancé avec -H 0.0.0.0 : l'URL vue par le serveur porte 0.0.0.0, l'en-tête Host l'adresse tapée.
  const served = 'http://0.0.0.0:3000/connexion?suite=%2Fdashboard';
  assert.equal(loopbackRedirect(served, '127.0.0.1:3000', dev), 'http://localhost:3000/connexion?suite=%2Fdashboard');
  assert.equal(loopbackRedirect(served, 'localhost:3000', dev), null, 'déjà sur la bonne adresse : pas de boucle');
  assert.equal(loopbackRedirect(served, '192.168.1.20:3000', dev), null, 'le téléphone garde l’adresse du Mac');
  assert.equal(loopbackRedirect('http://127.0.0.1:3001/', null, dev), 'http://localhost:3001/');
  assert.equal(loopbackRedirect('http://localhost:3000/dashboard', 'localhost:3000', dev), null);
  assert.equal(loopbackRedirect('http://127.0.0.1:3000/', '127.0.0.1:3000', prod), null, 'en ligne, rien n’est redirigé');
});

test('messages de connexion : la vraie raison, jamais un « réessayez » trompeur', () => {
  assert.match(messageFor({ code: 'INVALID_ORIGIN', status: 403 }, 'x')!, /adresse habituelle/);
  assert.match(messageFor({ status: 429 }, 'x')!, /Trop d’essais/);
  assert.match(messageFor({ status: 500 }, 'x')!, /ne répond pas/);
  assert.match(messageFor({ status: 0 }, 'x')!, /ne répond pas/);
  assert.equal(messageFor({ code: 'INVALID_EMAIL_OR_PASSWORD', status: 401 }, 'x'), 'E-mail ou mot de passe incorrect.');
  assert.equal(messageFor({ code: 'AUTRE', status: 400 }, 'Connexion impossible.'), 'Connexion impossible.');
  assert.equal(messageFor(null, 'x'), null);
});
