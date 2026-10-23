import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateQuote, PriceItemInputSchema, QuoteLineInputSchema, QuoteOptionsSchema } from '@/lib/quotes/calculation';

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

test('refuse une remise supérieure à la limite constitutionnelle', () => {
  assert.throws(() => calculateQuote([], 16), RangeError);
});

test('valide les quantités et la durée de validité du devis', () => {
  assert.equal(QuoteLineInputSchema.safeParse({ priceItemId: '2', quantity: '3' }).success, true);
  assert.equal(QuoteLineInputSchema.safeParse({ priceItemId: '2', quantity: '0' }).success, false);
  assert.equal(QuoteOptionsSchema.safeParse({ discountPercent: '15', validityDays: '30' }).success, true);
  assert.equal(QuoteOptionsSchema.safeParse({ discountPercent: '16', validityDays: '30' }).success, false);
});

test('valide le prix du catalogue sans transformer un champ vide en zéro', () => {
  const input = { name: 'Consultation', description: '', priceCents: '0', unit: 'forfait', vatRate: '20' };
  assert.equal(PriceItemInputSchema.safeParse(input).success, true);
  assert.equal(PriceItemInputSchema.safeParse({ ...input, priceCents: '' }).success, false);
  assert.equal(PriceItemInputSchema.safeParse({ ...input, priceCents: '12,50' }).data?.priceCents, 1250);
  assert.equal(PriceItemInputSchema.safeParse({ ...input, priceCents: '12,501' }).success, false);
});
