import test from 'node:test';
import assert from 'node:assert/strict';
import { baseUrl, canonicalUrl, cookieSecure } from '../lib/http/site';

test('cookie Secure seulement en https (Safari refuse Secure sur http://localhost)', () => {
  assert.equal(cookieSecure({ BASE_URL: 'http://localhost:3000' }), false);
  assert.equal(cookieSecure({}), false);
  assert.equal(cookieSecure({ BASE_URL: 'https://app.aumatly.fr/' }), true);
});

test('adresse de base sans barre finale', () => {
  assert.equal(baseUrl({ BASE_URL: 'https://app.aumatly.fr/' }), 'https://app.aumatly.fr');
  assert.equal(baseUrl({}), 'http://localhost:3000');
});

test('127.0.0.1 renvoie vers localhost quand BASE_URL dit localhost, en gardant la page', () => {
  assert.equal(canonicalUrl('http://127.0.0.1:3000/dashboard?x=1', { BASE_URL: 'http://localhost:3000' }), 'http://localhost:3000/dashboard?x=1');
  assert.equal(canonicalUrl('http://localhost:3000/', { BASE_URL: 'http://localhost:3000' }), null);
});

test('autre port en local : pas de redirection (les cookies ne dépendent pas du port)', () => {
  assert.equal(canonicalUrl('http://localhost:3100/connexion', { BASE_URL: 'http://localhost:3000' }), null);
  assert.equal(canonicalUrl('http://127.0.0.1:3100/connexion', { BASE_URL: 'http://localhost:3000' }), 'http://localhost:3100/connexion');
});

test('en ligne, on ne touche pas aux hôtes (hébergeur, aperçus)', () => {
  assert.equal(canonicalUrl('https://preview-123.vercel.app/', { BASE_URL: 'https://app.aumatly.fr' }), null);
  assert.equal(canonicalUrl('http://localhost:3000/', { BASE_URL: 'https://app.aumatly.fr' }), null);
});
