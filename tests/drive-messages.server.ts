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

test('Sheets : tableau supprimé ou fermé → une phrase claire et la liste des tableaux, jamais « a répondu 404 »', async () => {
  const { googleErrorMessage, sheetErrorAction } = await import('@/lib/google/messages');
  const { GoogleSheetsError } = await import('@/lib/google/spreadsheets');
  const gone = new GoogleSheetsError('Google Sheets a répondu 404.', 404);
  assert.equal(googleErrorMessage(gone, 'Google Sheets'), 'Ce tableau n’existe plus dans votre Google Drive.');
  assert.equal(sheetErrorAction(gone), 'list');
  const closed = new GoogleSheetsError('Google Sheets a répondu 403.', 403);
  assert.equal(googleErrorMessage(closed, 'Google Sheets'), 'Votre compte Google n’a pas accès à ce tableau.');
  assert.equal(sheetErrorAction(closed), 'list');
  const broken = new GoogleSheetsError('Google Sheets a répondu 500.', 500);
  assert.equal(googleErrorMessage(broken, 'Google Sheets', 'Ce tableau n’a pas pu être ouvert.'), 'Ce tableau n’a pas pu être ouvert.');
  assert.equal(sheetErrorAction(broken), 'retry');
  assert.equal(sheetErrorAction(new GoogleConnectionError('absent')), 'reconnect');
});

test('Drive : fichier supprimé → une phrase claire, jamais le code renvoyé par Google', async () => {
  const { GoogleDriveApiError } = await import('@/lib/google/drive-api');
  assert.equal(driveErrorMessage(new GoogleDriveApiError('Google Drive a répondu 404 {"error":{"code":404}}', 404)), 'Ce fichier n’existe plus dans votre Google Drive.');
  assert.equal(driveErrorMessage(new GoogleDriveApiError('Google Drive a répondu 403.', 403)), 'Votre compte Google n’a pas accès à ce fichier.');
  assert.equal(driveErrorMessage(new GoogleDriveApiError('Google Drive a répondu 502.', 502), 'Lecture impossible.'), 'Lecture impossible.');
});
