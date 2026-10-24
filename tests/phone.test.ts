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
