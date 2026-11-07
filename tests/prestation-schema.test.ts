import assert from 'node:assert/strict';
import test from 'node:test';
import { PriceCentsSchema, PrestationInputSchema } from '@/lib/prestations/schema';

const base = { name: ' Reportage photo ', category: '', description: '', price: '1 200,50', unit: 'forfait', vatRate: '20', durationHours: '', durationMinutes: '', defaultQuantity: '', conditions: '' };

test('prix saisis en euros : centimes exacts, jamais un champ vide transformé en zéro', () => {
  assert.equal(PriceCentsSchema.parse('1 200,50'), 120_050);
  assert.equal(PriceCentsSchema.parse('1200.5'), 120_050);
  assert.equal(PriceCentsSchema.parse('0'), 0);
  assert.equal(PriceCentsSchema.parse('85 €'), 8_500);
  assert.equal(PriceCentsSchema.safeParse('').success, false);
  assert.equal(PriceCentsSchema.safeParse('12,501').success, false);
  assert.equal(PriceCentsSchema.safeParse('-5').success, false);
  assert.equal(PriceCentsSchema.safeParse('2000000').success, false);
});

test('une prestation complète : durée, quantité, formules, options et fichiers validés', () => {
  const value = PrestationInputSchema.parse({
    ...base, category: ' Photo ', durationHours: '2', durationMinutes: '30', defaultQuantity: '1', conditions: ' Acompte de 30 % ',
    variants: [{ name: 'Demi-journée', price: '650' }, { name: 'Journée', price: '1200,00' }],
    options: [{ name: 'Album 30×30', price: 150 }],
    attachments: [{ name: 'Galerie', url: 'https://exemple.fr/galerie' }, { name: 'Exemple.jpg', url: 'https://drive.google.com/file/d/abcdefghij1234/view', driveFileId: 'abcdefghij1234', mimeType: 'image/jpeg' }],
  });
  assert.deepEqual(value, {
    name: 'Reportage photo', category: 'Photo', description: null, priceCents: 120_050, unit: 'forfait', vatRate: 20,
    durationMinutes: 150, defaultQuantity: 1, conditions: 'Acompte de 30 %',
    variants: [{ name: 'Demi-journée', priceCents: 65_000 }, { name: 'Journée', priceCents: 120_000 }],
    options: [{ name: 'Album 30×30', priceCents: 15_000 }],
    attachments: [{ name: 'Galerie', url: 'https://exemple.fr/galerie' }, { name: 'Exemple.jpg', url: 'https://drive.google.com/file/d/abcdefghij1234/view', driveFileId: 'abcdefghij1234', mimeType: 'image/jpeg' }],
  });
  const minimal = PrestationInputSchema.parse(base);
  assert.equal(minimal.durationMinutes, null, 'pas de durée : rien d’inventé');
  assert.equal(minimal.defaultQuantity, null);
  assert.deepEqual([minimal.variants, minimal.options, minimal.attachments], [[], [], []]);
});

test('erreurs claires : nom, prix, unité, TVA, durée, doublons, liens', () => {
  const message = (input: Record<string, unknown>) => PrestationInputSchema.safeParse({ ...base, ...input }).error?.issues[0]?.message;
  assert.match(message({ name: '  ' })!, /nom/);
  assert.match(message({ price: '' })!, /prix/);
  assert.match(message({ unit: '' })!, /unité/);
  assert.match(message({ vatRate: '5,555' })!, /deux décimales/);
  assert.match(message({ vatRate: '120' })!, /TVA invalide/);
  assert.match(message({ vatRate: 'vingt' })!, /TVA invalide/);
  // Taux réduits français : saisis avec la virgule ou le point.
  assert.equal(PrestationInputSchema.parse({ ...base, vatRate: '5,5' }).vatRate, 5.5);
  assert.equal(PrestationInputSchema.parse({ ...base, vatRate: '2.1' }).vatRate, 2.1);
  assert.match(message({ durationMinutes: '75' })!, /minutes/);
  assert.match(message({ defaultQuantity: '0' })!, /quantité/);
  assert.match(message({ variants: [{ name: 'Journée', price: '1' }, { name: 'journée', price: '2' }] })!, /deux fois/);
  assert.match(message({ options: [{ name: '', price: '1' }] })!, /nom/);
  assert.match(message({ attachments: [{ name: 'Site', url: 'http://exemple.fr' }] })!, /https/);
  assert.match(message({ attachments: [{ name: 'Script', url: 'javascript:alert(1)' }] })!, /Lien invalide|https/);
});
