import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeTotals, euros, lineTotalCents, parseEuros } from '../lib/quotes/money';

const line = (quantity: number, unitPriceCents: number, vatRate = 2000) => ({ itemId: null, name: 'x', description: null, unit: 'forfait', quantity, unitPriceCents, vatRate });

test('lignes et TVA à 20 % : exact au centime', () => {
  const totals = computeTotals([line(1, 160000), line(120, 1250)]);
  assert.equal(totals.htCents, 310000);
  assert.equal(totals.vatCents, 62000);
  assert.equal(totals.ttcCents, 372000);
});

test('arrondis : 3 × 33,33 € et quantités décimales', () => {
  assert.equal(lineTotalCents({ quantity: 3, unitPriceCents: 3333 }), 9999);
  assert.equal(lineTotalCents({ quantity: 1.5, unitPriceCents: 3333 }), 5000); // 4999,5 → 5000
  const totals = computeTotals([line(1, 1)]); // 0,01 € HT → TVA 0,002 € → 0
  assert.equal(totals.vatCents, 0);
  assert.equal(totals.ttcCents, 1);
});

test('plusieurs taux, remise répartie au prorata, total cohérent', () => {
  const totals = computeTotals([line(1, 100000, 2000), line(1, 50000, 1000), line(2, 10000, 550)], 30000);
  assert.equal(totals.htCents, 170000);
  assert.equal(totals.discountCents, 30000);
  assert.equal(totals.netHtCents, 140000);
  assert.equal(totals.byRate.reduce((sum, rate) => sum + rate.baseCents, 0), 140000, 'la remise est entièrement répartie');
  const expectedVat = totals.byRate.reduce((sum, rate) => sum + Math.round((rate.baseCents * rate.vatRate) / 10000), 0);
  assert.equal(totals.vatCents, expectedVat);
  assert.equal(totals.ttcCents, totals.netHtCents + totals.vatCents);
});

test('remise jamais supérieure au total, ni négative ; acompte borné', () => {
  assert.equal(computeTotals([line(1, 1000)], 5000).netHtCents, 0);
  assert.equal(computeTotals([line(1, 1000)], -500).discountCents, 0);
  const totals = computeTotals([line(1, 100000)], 0, 30);
  assert.equal(totals.depositCents, 36000); // 30 % de 1 200,00 €
  assert.equal(computeTotals([line(1, 100000)], 0, 150).depositCents, 120000);
});

test('affichage et saisie des montants', () => {
  assert.equal(euros(123456).replace(/\s/g, ' '), '1 234,56 €');
  assert.equal(parseEuros('1 234,5'), 123450);
  assert.equal(parseEuros('1600'), 160000);
  assert.equal(parseEuros('12,345'), null);
  assert.equal(parseEuros('abc'), null);
});
