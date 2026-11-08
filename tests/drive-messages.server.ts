import test from 'node:test';
import assert from 'node:assert/strict';
import { GoogleConnectionError } from '@/lib/google/connection';
import { driveErrorMessage } from '@/lib/drive/messages';

const OFFLINE = 'Google Drive ne répond pas pour l’instant. Réessayez dans un moment.';

test('Drive : une coupure réseau devient une phrase claire, jamais « fetch failed »', () => {
  assert.equal(driveErrorMessage(new TypeError('fetch failed')), OFFLINE);
  const cut = new TypeError('fetch failed', { cause: Object.assign(new Error('other side closed'), { code: 'UND_ERR_SOCKET' }) });
  assert.equal(driveErrorMessage(cut), OFFLINE);
  assert.equal(driveErrorMessage(Object.assign(new Error('délai'), { name: 'TimeoutError' })), OFFLINE);
  // Adresse introuvable ou connexion refusée (hors ligne, proxy) : même phrase, quel que soit le code réseau.
  assert.equal(driveErrorMessage(new TypeError('fetch failed', { cause: Object.assign(new Error('getaddrinfo ENOTFOUND www.googleapis.com'), { code: 'ENOTFOUND' }) })), OFFLINE);
  assert.equal(driveErrorMessage(new TypeError('fetch failed', { cause: Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }) })), OFFLINE);
});

test('Drive : Google non relié invite à le connecter ; un message d’Aumatly reste tel quel', () => {
  assert.equal(driveErrorMessage(new GoogleConnectionError('absent')), 'Connectez votre Google Drive pour synchroniser vos dossiers.');
  assert.equal(driveErrorMessage(new Error('Nom de dossier requis.')), 'Nom de dossier requis.');
  assert.equal(driveErrorMessage('inconnu', 'Création impossible.'), 'Création impossible.');
  assert.equal(driveErrorMessage(undefined), 'Erreur inattendue.');
});

test('Sheets : même phrase claire pour le tableur, et une invitation à relier Google', async () => {
  const { googleErrorMessage } = await import('@/lib/google/messages');
  assert.equal(googleErrorMessage(new TypeError('fetch failed'), 'Google Sheets'), 'Google Sheets ne répond pas pour l’instant. Réessayez dans un moment.');
  assert.equal(googleErrorMessage(new GoogleConnectionError('absent'), 'Google Sheets'), 'Reliez Google pour ouvrir vos tableaux.');
  assert.equal(googleErrorMessage(new Error('Ce tableau a été supprimé.'), 'Google Sheets'), 'Ce tableau a été supprimé.');
});
