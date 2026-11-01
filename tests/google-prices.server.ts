import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { and, asc, eq } from 'drizzle-orm';
import * as schema from '@/lib/db/schema';
import { buildGoogleConfig } from '@/lib/google/destination';
import { PriceSaveError, pullPrices, removePrice, savePrice } from '@/lib/google/price-sync';
import { PRICE_HEADERS } from '@/lib/google/spreadsheets';
import { FakeGoogleSheets } from './fixtures/fake-google-sheets';

// Catalogue des tarifs ↔ onglet « Tarifs » : plus de bouton d'import, les deux restent identiques.
test('tarifs : l’onglet Tarifs et le catalogue restent identiques, sans import manuel', async (t) => {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  (globalThis as typeof globalThis & { __db?: unknown }).__db = database;
  const envNames = ['AUTH_SECRET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_TOKEN_URL'] as const;
  const previousEnv = Object.fromEntries(envNames.map((name) => [name, process.env[name]]));
  const previousFetch = globalThis.fetch;
  Object.assign(process.env, { AUTH_SECRET: 'google-prices-test-secret-000000000000000', GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-secret' });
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

  const google = new FakeGoogleSheets('tableur-tarifs-a1', [
    { title: 'Demandes', sheetId: 0 },
    // Ligne saisie dans Google (nombre), ligne venue de l'ancien import (texte « 1 500,50 »).
    { title: 'Tarifs', sheetId: 11, rows: [[...PRICE_HEADERS], ['Reportage photo', 'Journée complète', 1800, 'forfait', 20], ['Album', '', '150,50', 'pièce', '20']] },
    { title: 'Devis', sheetId: 12 },
  ]);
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
    config: buildGoogleConfig({ email: 'a@exemple.fr', refreshToken: 'refresh-a', services: ['gmail', 'calendar', 'sheets', 'docs', 'drive'], spreadsheetId: 'tableur-tarifs-a1', fullConsent: true }),
  });
  // Prestation créée dans Aumatly avant la synchronisation automatique : elle ne doit pas disparaître.
  await database.insert(schema.priceItems).values([
    { teamId: teamA.id, name: 'Drone', priceCents: 30000, unit: 'forfait', vatRate: 20 },
    { teamId: teamB.id, name: 'Prestation du studio B', priceCents: 100, unit: 'forfait', vatRate: 20 },
  ]);
  const catalog = (teamId: number) => database.select().from(schema.priceItems)
    .where(and(eq(schema.priceItems.teamId, teamId), eq(schema.priceItems.active, true))).orderBy(asc(schema.priceItems.name));

  await t.test('premier passage : les deux côtés réunis, rien n’est retiré', async () => {
    const state = await pullPrices(teamA.id);
    assert.equal(state.status, 'synced');
    assert.deepEqual((await catalog(teamA.id)).map((item) => [item.name, item.priceCents, item.unit]), [['Album', 15050, 'pièce'], ['Drone', 30000, 'forfait'], ['Reportage photo', 180000, 'forfait']]);
    assert.deepEqual(google.values('Tarifs').at(-1), ['Drone', '', 300, 'forfait', 20], 'la prestation d’Aumatly est ajoutée sous les lignes du tableur');
    assert.ok(!JSON.stringify(google.sheets).includes('studio B'));
  });

  await t.test('ligne supprimée dans Google : la prestation quitte le catalogue ; ligne en cours de saisie : gardée telle quelle', async () => {
    const tarifs = google.sheet('Tarifs')!;
    tarifs.grid = tarifs.grid.filter((row) => row[0] !== 'Album');
    tarifs.grid[1]![2] = '18OO'; // prix mal saisi (lettre O)
    const state = await pullPrices(teamA.id);
    assert.equal(state.status, 'synced');
    assert.deepEqual(state.status === 'synced' ? state.problems : [], ['Ligne 2 : le prix HT de « Reportage photo » est illisible.']);
    assert.deepEqual((await catalog(teamA.id)).map((item) => [item.name, item.priceCents]), [['Drone', 30000], ['Reportage photo', 180000]]);
  });

  await t.test('modification dans Aumatly : la même ligne est réécrite dans Google, rien d’autre', async () => {
    google.sheet('Tarifs')!.grid[1]![2] = 1800;
    const drone = (await catalog(teamA.id)).find((item) => item.name === 'Drone')!;
    google.calls.length = 0;
    await savePrice(teamA.id, { id: drone.id, name: 'Drone 4K', description: 'Vues aériennes', priceCents: 35000, unit: 'forfait', vatRate: 20 });
    const writes = google.calls.filter((call) => call.method !== 'GET');
    assert.equal(writes.length, 1);
    assert.match(decodeURIComponent(writes[0]!.url), /Tarifs!A3:E3\?valueInputOption=RAW/);
    assert.deepEqual(google.values('Tarifs')[2], ['Drone 4K', 'Vues aériennes', 350, 'forfait', 20]);
    const updated = (await catalog(teamA.id)).find((item) => item.id === drone.id);
    assert.equal(updated?.name, 'Drone 4K', 'même prestation, renommée (les devis passés la retrouvent)');
  });

  await t.test('ajout dans Aumatly : nouvelle ligne dans Google ; doublon refusé', async () => {
    await savePrice(teamA.id, { name: 'Livre d’or', description: null, priceCents: 9000, unit: 'pièce', vatRate: 20 });
    assert.deepEqual(google.values('Tarifs').at(-1), ['Livre d’or', '', 90, 'pièce', 20]);
    await assert.rejects(savePrice(teamA.id, { name: 'reportage PHOTO', description: null, priceCents: 1, unit: 'forfait', vatRate: 20 }), PriceSaveError);
  });

  await t.test('retrait dans Aumatly : la ligne disparaît de Google, puis du catalogue', async () => {
    const book = (await catalog(teamA.id)).find((item) => item.name === 'Livre d’or')!;
    await removePrice(teamA.id, book.id);
    assert.ok(!google.values('Tarifs').some((row) => row[0] === 'Livre d’or'));
    assert.ok(!(await catalog(teamA.id)).some((item) => item.id === book.id));
  });

  await t.test('Google refuse l’écriture : rien n’est enregistré dans Aumatly', async () => {
    const before = await catalog(teamA.id);
    google.failNext = 503;
    await assert.rejects(savePrice(teamA.id, { name: 'Vidéo', description: null, priceCents: 50000, unit: 'forfait', vatRate: 20 }));
    assert.deepEqual(await catalog(teamA.id), before);
  });

  await t.test('sans tableur relié : le catalogue d’Aumatly se modifie seul, et un autre espace reste intouché', async () => {
    assert.deepEqual(await pullPrices(teamB.id), { status: 'no-sheet' });
    await savePrice(teamB.id, { name: 'Bouquet', description: null, priceCents: 4000, unit: 'pièce', vatRate: 10 });
    assert.deepEqual((await catalog(teamB.id)).map((item) => item.name), ['Bouquet', 'Prestation du studio B']);
    const foreign = (await catalog(teamA.id))[0]!;
    await assert.rejects(savePrice(teamB.id, { id: foreign.id, name: 'Piratée', description: null, priceCents: 1, unit: 'forfait', vatRate: 20 }), PriceSaveError);
    await removePrice(teamB.id, foreign.id);
    assert.ok((await catalog(teamA.id)).some((item) => item.id === foreign.id), 'retrait refusé hors de son espace');
  });
});
