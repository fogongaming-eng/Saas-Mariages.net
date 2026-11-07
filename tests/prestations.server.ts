import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { eq } from 'drizzle-orm';
import * as schema from '@/lib/db/schema';
import { buildGoogleConfig } from '@/lib/google/destination';
import { PRICE_HEADERS } from '@/lib/google/spreadsheets';
import { PrestationError, categoriesOf, duplicatePrestation, getPrestation, listPrestations, removePrestation, savePrestation } from '@/lib/prestations/service';
import { createQuote, QuoteError } from '@/lib/quotes/service';
import { FakeGoogleSheets } from './fixtures/fake-google-sheets';

const fields = { category: '', description: '', durationHours: '', durationMinutes: '', defaultQuantity: '', conditions: '' };

// Bibliothèque de prestations : la base est réelle (PGlite) ; l'onglet Tarifs du tableur Aumatly est tenu en mémoire.
test('prestations : bibliothèque complète, reprise dans les devis, jamais chez un autre', async (t) => {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  (globalThis as typeof globalThis & { __db?: unknown }).__db = database;
  const envNames = ['AUTH_SECRET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_TOKEN_URL'] as const;
  const previousEnv = Object.fromEntries(envNames.map((name) => [name, process.env[name]]));
  const previousFetch = globalThis.fetch;
  Object.assign(process.env, { AUTH_SECRET: 'prestations-test-secret-0000000000000000', GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-secret' });
  delete process.env.GOOGLE_TOKEN_URL;
  t.after(async () => {
    globalThis.fetch = previousFetch;
    for (const name of envNames) {
      const value = previousEnv[name];
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await client.close();
  });

  const google = new FakeGoogleSheets('tableur-tarifs-a1', [{ title: 'Tarifs', sheetId: 11, rows: [[...PRICE_HEADERS]] }, { title: 'Devis', sheetId: 12 }]);
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url === 'https://oauth2.googleapis.com/token') return Response.json({ access_token: 'access-token' });
    const handled = google.handle(url, init);
    if (handled) return handled;
    throw new Error(`Requête Google inattendue : ${init?.method ?? 'GET'} ${url}`);
  }) as typeof fetch;

  const [teamA, teamB] = await database.insert(schema.teams).values([{ name: 'Studio A' }, { name: 'Studio B' }]).returning();
  assert.ok(teamA && teamB);
  await database.insert(schema.destinations).values({
    teamId: teamA.id, kind: 'google', label: 'Google — a@exemple.fr',
    config: buildGoogleConfig({ email: 'a@exemple.fr', refreshToken: 'refresh-a', services: ['sheets', 'drive'], spreadsheetId: 'tableur-tarifs-a1', fullConsent: true }),
  });
  const [lead] = await database.insert(schema.leads).values({ teamId: teamA.id, coupleName: 'Léa & Thomas', weddingDate: '2027-06-12', source: 'manuel' }).returning();
  assert.ok(lead);

  let photo = 0;
  await t.test('+ Nouvelle prestation : la fiche complète, les prix de base aussi dans l’onglet Tarifs', async () => {
    photo = await savePrestation(teamA.id, {
      ...fields, name: 'Reportage photo', category: 'Photo', description: 'Préparatifs, cérémonie, soirée.', price: '1 200', unit: 'forfait', vatRate: '20',
      durationHours: '8', defaultQuantity: '1', conditions: 'Acompte de 30 % à la réservation.',
      variants: [{ name: 'Demi-journée', price: '650' }, { name: 'Journée complète', price: '1 500' }],
      options: [{ name: 'Album 30×30', price: '250' }, { name: 'Drone', price: '180,50' }],
      attachments: [{ name: 'Galerie', url: 'https://exemple.fr/galerie' }],
    });
    const saved = await getPrestation(teamA.id, photo);
    assert.equal(saved?.category, 'Photo');
    assert.equal(saved?.durationMinutes, 480);
    assert.deepEqual(saved?.variants, [{ name: 'Demi-journée', priceCents: 65_000 }, { name: 'Journée complète', priceCents: 150_000 }]);
    assert.deepEqual(saved?.options, [{ name: 'Album 30×30', priceCents: 25_000 }, { name: 'Drone', priceCents: 18_050 }]);
    assert.equal(saved?.conditions, 'Acompte de 30 % à la réservation.');
    assert.deepEqual(saved?.attachments, [{ name: 'Galerie', url: 'https://exemple.fr/galerie' }]);
    assert.deepEqual(google.values('Tarifs').at(-1), ['Reportage photo', 'Préparatifs, cérémonie, soirée.', 1200, 'forfait', 20], 'nom, description, prix, unité, TVA dans le tableur');
  });

  await t.test('modifier : la ligne du tableur suit, les formules et options aussi dans Aumatly', async () => {
    await savePrestation(teamA.id, {
      ...fields, name: 'Reportage photo', category: 'Photo', price: '1 250,00', unit: 'forfait', vatRate: '20', durationHours: '9',
      variants: [{ name: 'Journée complète', price: '1 550' }], options: [{ name: 'Drone', price: '200' }], attachments: [],
    }, photo);
    const saved = await getPrestation(teamA.id, photo);
    assert.equal(saved?.priceCents, 125_000);
    assert.equal(saved?.durationMinutes, 540);
    assert.deepEqual(saved?.variants, [{ name: 'Journée complète', priceCents: 155_000 }]);
    assert.equal(google.values('Tarifs').filter((row) => row[0] === 'Reportage photo').length, 1, 'pas de ligne en double');
    assert.equal(google.values('Tarifs').find((row) => row[0] === 'Reportage photo')![2], 1250);
  });

  await t.test('erreurs : fiche invalide, doublon de nom, prestation d’un autre espace', async () => {
    await assert.rejects(savePrestation(teamA.id, { ...fields, name: 'Sans prix', price: '', unit: 'forfait', vatRate: '20' }), PrestationError);
    await assert.rejects(savePrestation(teamA.id, { ...fields, name: 'reportage PHOTO', price: '10', unit: 'forfait', vatRate: '20' }), /existe déjà/);
    await assert.rejects(savePrestation(teamB.id, { ...fields, name: 'Piratage', price: '1', unit: 'forfait', vatRate: '20' }, photo), /n’existe plus/, 'un autre espace ne modifie pas cette prestation');
    assert.equal((await getPrestation(teamA.id, photo))?.name, 'Reportage photo');
    assert.equal(await getPrestation(teamB.id, photo), null);
    await assert.rejects(removePrestation(teamB.id, photo), PrestationError);
    // Sans tableur relié non plus, deux prestations du même nom ne coexistent pas.
    await savePrestation(teamB.id, { ...fields, name: 'Menu', price: '85', unit: 'par personne', vatRate: '10' });
    await assert.rejects(savePrestation(teamB.id, { ...fields, name: ' menu ', price: '90', unit: 'par personne', vatRate: '10' }), /existe déjà/);
    assert.deepEqual((await listPrestations(teamB.id)).map((item) => item.name), ['Menu'], 'chaque espace a sa bibliothèque');
  });

  await t.test('dupliquer : une copie complète à ajuster, sous un nom libre', async () => {
    const copy = await duplicatePrestation(teamA.id, photo);
    const again = await duplicatePrestation(teamA.id, photo);
    const [first, second] = [await getPrestation(teamA.id, copy), await getPrestation(teamA.id, again)];
    assert.equal(first?.name, 'Reportage photo (copie)');
    assert.equal(second?.name, 'Reportage photo (copie 2)');
    assert.deepEqual(first?.variants, [{ name: 'Journée complète', priceCents: 155_000 }]);
    assert.equal(first?.durationMinutes, 540);
    await removePrestation(teamA.id, again);
    assert.deepEqual((await listPrestations(teamA.id)).map((item) => item.name), ['Reportage photo', 'Reportage photo (copie)']);
    assert.ok(!google.values('Tarifs').some((row) => row[0] === 'Reportage photo (copie 2)'), 'retirée du tableur aussi');
    assert.deepEqual(categoriesOf(await listPrestations(teamA.id)), ['Photo']);
  });

  await t.test('devis : formule et options reprises de la bibliothèque, à la même quantité, jamais d’un autre prix', async () => {
    const result = await createQuote({
      teamId: teamA.id, leadId: lead.id, userId: 1, discountPercent: 0, validityDays: 30,
      items: [{ priceItemId: photo, quantity: 1, variant: 'Journée complète', options: ['Drone', 'Drone'] }],
    });
    assert.deepEqual(result.quote.lines.map((line) => [line.name, line.quantity, line.unitPriceCents, line.vatRate]), [
      ['Reportage photo — Journée complète', 1, 155_000, 20],
      ['Reportage photo — option : Drone', 1, 20_000, 20],
    ]);
    assert.equal(result.quote.totalCents, Math.round((155_000 + 20_000) * 1.2));
    const base = await createQuote({ teamId: teamA.id, leadId: lead.id, userId: 1, discountPercent: 0, validityDays: 30, items: [{ priceItemId: photo, quantity: 2 }] });
    assert.deepEqual(base.quote.lines.map((line) => [line.name, line.unitPriceCents]), [['Reportage photo', 125_000]], 'sans formule : le prix de base');
    await assert.rejects(createQuote({ teamId: teamA.id, leadId: lead.id, userId: 1, discountPercent: 0, validityDays: 30, items: [{ priceItemId: photo, quantity: 1, variant: 'Formule inventée' }] }), QuoteError);
    await assert.rejects(createQuote({ teamId: teamA.id, leadId: lead.id, userId: 1, discountPercent: 0, validityDays: 30, items: [{ priceItemId: photo, quantity: 1, options: ['Feu d’artifice'] }] }), /n’existe plus/);
    const [stored] = await database.select().from(schema.quotes).where(eq(schema.quotes.id, result.quote.id));
    assert.equal(stored?.lines.length, 2);
  });
});
