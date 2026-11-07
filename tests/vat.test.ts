import assert from 'node:assert/strict';
import test from 'node:test';
import { formatVatRate, parseVatRate, VAT_SUGGESTIONS } from '@/lib/quotes/vat';

test('TVA : la saisie française, les cellules de tableur et les taux réduits', () => {
  assert.equal(parseVatRate('20'), 20);
  assert.equal(parseVatRate('5,5'), 5.5);
  assert.equal(parseVatRate(' 5.5 % '), 5.5);
  assert.equal(parseVatRate('2,10'), 2.1);
  assert.equal(parseVatRate(0.055), 5.5, 'une cellule « 5,5 % » de Google Sheets arrive en 0,055');
  assert.equal(parseVatRate(0.2), 20);
  assert.equal(parseVatRate(10), 10);
  assert.equal(parseVatRate(0), 0);
  for (const wrong of ['', 'vingt', '-5', '101', '5,555', '5,5,5', null, undefined, Number.NaN, 150, 5.555]) {
    assert.equal(parseVatRate(wrong), null, `refusé : ${String(wrong)}`);
  }
  assert.ok(VAT_SUGGESTIONS.includes(5.5));
});

test('TVA : affichée avec la virgule, sans zéro inutile', () => {
  assert.equal(formatVatRate(20), '20 %');
  assert.equal(formatVatRate(5.5), '5,5 %');
  assert.equal(formatVatRate(2.1), '2,1 %');
  assert.equal(formatVatRate(0), '0 %');
});
