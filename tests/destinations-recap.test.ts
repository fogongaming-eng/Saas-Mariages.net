import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDestination } from '../lib/connector/destinations';
import { buildRecap, formatDateFr } from '../lib/connector/recap';

test('destinations : valide Discord, Telegram et webhook, refuse le reste', () => {
  assert.equal(checkDestination('discord', { webhookUrl: 'https://discord.com/api/webhooks/123/abc-DEF_1' }).ok, true);
  assert.equal(checkDestination('discord', { webhookUrl: 'https://autre.fr/api/webhooks/1/a' }).ok, false);
  const telegram = checkDestination('telegram', { botToken: '123456:ABC-def_1', chatId: '-100123' });
  assert.deepEqual(telegram.ok && telegram.config, { botToken: '123456:ABC-def_1', chatId: '-100123' });
  assert.equal(checkDestination('telegram', { botToken: 'nimporte', chatId: '1' }).ok, false);
  assert.equal(checkDestination('webhook', { url: 'http://exemple.fr' }).ok, false);
  const hook = checkDestination('webhook', { url: 'https://hook.exemple.fr/a', secret: ' s ' });
  assert.deepEqual(hook.ok && hook.config, { url: 'https://hook.exemple.fr/a', secret: 's' });
  assert.equal(checkDestination('sms', {}).ok, false);
  const google = checkDestination('google', { clientId: 'i', clientSecret: 's', refreshToken: 'r', calendarId: 'primary', spreadsheetId: 'https://docs.google.com/spreadsheets/d/AbC_123-x/edit#gid=0', documentId: '' });
  assert.deepEqual(google.ok && google.config, { clientId: 'i', clientSecret: 's', refreshToken: 'r', calendarId: 'primary', spreadsheetId: 'AbC_123-x' });
  assert.equal(checkDestination('google', { clientId: 'i', clientSecret: 's', refreshToken: 'r' }).ok, false);
  assert.equal(checkDestination('google', { calendarId: 'primary' }).ok, false);
});

test('récapitulatif : champs présents seulement, date en français, alerte de conflit', () => {
  assert.equal(formatDateFr('2027-06-14'), '14 juin 2027');
  assert.equal(formatDateFr(null), null);
  const recap = buildRecap({ coupleName: 'Léa & Thomas', email: 'l@x.fr', phone: null, weddingDate: '2027-06-14', location: null, guests: 120, budget: 2500, message: 'Bonjour,\n  êtes-vous libre ?', source: 'mariages_net', dateConflict: true });
  assert.match(recap, /Client : Léa & Thomas/);
  assert.match(recap, /Mariage : 14 juin 2027 \(⚠ date déjà réservée\)/);
  assert.match(recap, /Invités : 120/);
  assert.match(recap, /Origine : Mariages\.net/);
  assert.match(recap, /Demande : Bonjour, êtes-vous libre \?/);
  assert.doesNotMatch(recap, /Lieu|Téléphone|null/);
});
