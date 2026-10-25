import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatPhone, toE164 } from '../lib/phone';

test('numéros français écrits de toutes les façons → même numéro international', () => {
  for (const raw of ['06 12 34 56 78', '06.12.34.56.78', '0612345678', '+33 6 12 34 56 78', '+33612345678', '0033 6 12 34 56 78', '+33 (0)6 12 34 56 78', '6 12 34 56 78']) {
    assert.equal(toE164(raw), '+33612345678', raw);
  }
});

test('numéros étrangers conservés, numéros inexploitables refusés', () => {
  assert.equal(toE164('+32 470 12 34 56'), '+32470123456');
  assert.equal(toE164('+41 79 123 45 67'), '+41791234567');
  for (const raw of [null, '', 'pas de numéro', '12', '+33 6 12 34', '+0612345678']) assert.equal(toE164(raw), null, String(raw));
});

test('affichage lisible', () => {
  assert.equal(formatPhone('+33612345678'), '+33 6 12 34 56 78');
  assert.equal(formatPhone('+32470123456'), '+32470123456');
});

test('salutation : un vrai prénom seulement', async () => {
  const { firstNameOf } = await import('../lib/greeting');
  assert.equal(firstNameOf('Camille Martin', 'Atelier Lumière'), 'Camille');
  assert.equal(firstNameOf('Studio Pivoine', 'Studio Pivoine'), null, 'nom de l’entreprise repris à l’inscription');
  assert.equal(firstNameOf('camille.martin', 'Atelier'), null, 'début de l’adresse e-mail');
  assert.equal(firstNameOf('', 'Atelier'), null);
  assert.equal(firstNameOf(null), null);
});
