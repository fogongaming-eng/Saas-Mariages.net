import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateQuote, QuoteLineInputSchema, QuoteOptionsSchema } from '@/lib/quotes/calculation';

test('calcule les totaux par ligne, avec TVA et remise plafonnée', () => {
  const result = calculateQuote([
    { priceItemId: 1, name: 'Reportage photo', unit: 'forfait', quantity: 1, unitPriceCents: 120000, vatRate: 20 },
    { priceItemId: 2, name: 'Album', unit: 'unité', quantity: 2, unitPriceCents: 15000, vatRate: 10 },
  ], 10);
  assert.deepEqual(result, {
    subtotalCents: 150000,
    discountCents: 15000,
    taxCents: 24300,
    totalCents: 159300,
  });
});

test('taux réduits : 5,5 % sur une pièce montée, 10 % sur le menu', () => {
  const result = calculateQuote([
    { priceItemId: 1, name: 'Pièce montée', unit: 'forfait', quantity: 1, unitPriceCents: 45000, vatRate: 5.5 },
    { priceItemId: 2, name: 'Menu', unit: 'par personne', quantity: 100, unitPriceCents: 8500, vatRate: 10 },
  ], 0);
  assert.deepEqual(result, { subtotalCents: 895000, discountCents: 0, taxCents: 2475 + 85000, totalCents: 895000 + 2475 + 85000 });
});

test('refuse une remise supérieure à la limite constitutionnelle', () => {
  assert.throws(() => calculateQuote([], 16), RangeError);
});

test('valide les quantités et la durée de validité du devis', () => {
  assert.equal(QuoteLineInputSchema.safeParse({ priceItemId: '2', quantity: '3' }).success, true);
  assert.equal(QuoteLineInputSchema.safeParse({ priceItemId: '2', quantity: '0' }).success, false);
  assert.deepEqual(QuoteLineInputSchema.parse({ priceItemId: '2', quantity: '3', variant: '', options: ['Album'] }), { priceItemId: 2, quantity: 3, variant: null, options: ['Album'] });
  assert.equal(QuoteLineInputSchema.parse({ priceItemId: '2', quantity: '3', variant: ' Journée ' }).variant, 'Journée');
  assert.equal(QuoteOptionsSchema.safeParse({ discountPercent: '15', validityDays: '30' }).success, true);
  assert.equal(QuoteOptionsSchema.safeParse({ discountPercent: '16', validityDays: '30' }).success, false);
});
