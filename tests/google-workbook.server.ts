import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '@/lib/db/schema';
import { buildGoogleConfig } from '@/lib/google/destination';
import { WorkbookConflictError, loadWorkbook, saveWorkbook } from '@/lib/google/workbook-api';
import { payloadFromSnapshot } from '@/lib/google/workbook';

// Ouverture et enregistrement d'un tableur Google réel, Google étant simulé au niveau du réseau : on vérifie ce qui part
// vraiment chez Google, le refus d'écraser une modification faite ailleurs, et l'isolation entre espaces.
test('tableur intégré : ouverture complète, enregistrement en une mise à jour, aucune modification écrasée', async (t) => {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  (globalThis as typeof globalThis & { __db?: unknown }).__db = database;
  const envNames = ['AUTH_SECRET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_TOKEN_URL'] as const;
  const previousEnv = Object.fromEntries(envNames.map((name) => [name, process.env[name]]));
  const previousFetch = globalThis.fetch;
  Object.assign(process.env, { AUTH_SECRET: 'google-workbook-test-secret-00000000000', GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-secret' });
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

  let modifiedTime = '2026-11-01T10:00:00.000Z';
  const calls: { method: string; url: string; body?: unknown }[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = init?.method ?? 'GET';
    const text = typeof init?.body === 'string' ? init.body : '';
    calls.push({ method, url, body: text.startsWith('{') ? JSON.parse(text) : undefined });
    if (url === 'https://oauth2.googleapis.com/token') return Response.json({ access_token: 'access-token' });
    if (url.startsWith('https://www.googleapis.com/drive/v3/files/tableur-reel-0001')) return Response.json({ modifiedTime });
    if (url === 'https://sheets.googleapis.com/v4/spreadsheets/tableur-reel-0001?fields=sheets.properties') {
      return Response.json({ sheets: [{ properties: { sheetId: 0, title: 'Feuille 1', gridProperties: { rowCount: 1000, columnCount: 26 } } }] });
    }
    if (url.startsWith('https://sheets.googleapis.com/v4/spreadsheets/tableur-reel-0001?ranges=')) {
      return Response.json({
        spreadsheetId: 'tableur-reel-0001', properties: { title: 'Suivi des mariages' },
        sheets: [{
          properties: { sheetId: 0, title: 'Feuille 1', index: 0, gridProperties: { rowCount: 1000, columnCount: 26 } },
          data: [{ rowData: [{ values: [{ userEnteredValue: { stringValue: 'Couple' }, userEnteredFormat: { textFormat: { bold: true } } }, { userEnteredValue: { stringValue: 'Date' } }] }, { values: [{ userEnteredValue: { stringValue: 'Léa et Tom' } }] }] }],
        }],
      });
    }
    if (url === 'https://sheets.googleapis.com/v4/spreadsheets/tableur-reel-0001?fields=sheets.properties(sheetId%2CgridProperties)' || url === 'https://sheets.googleapis.com/v4/spreadsheets/tableur-reel-0001?fields=sheets.properties(sheetId,gridProperties)') {
      return Response.json({ sheets: [{ properties: { sheetId: 0, gridProperties: { rowCount: 1000, columnCount: 26 } } }] });
    }
    if (method === 'POST' && url === 'https://sheets.googleapis.com/v4/spreadsheets/tableur-reel-0001:batchUpdate') {
      modifiedTime = '2026-11-01T10:05:00.000Z';
      return Response.json({ replies: [] });
    }
    throw new Error(`Requête Google inattendue : ${method} ${url}`);
  }) as typeof fetch;

  const [teamA, teamB] = await database.insert(schema.teams).values([{ name: 'Studio A' }, { name: 'Studio B' }]).returning();
  assert.ok(teamA && teamB);
  await database.insert(schema.destinations).values({
    teamId: teamA.id, kind: 'google', label: 'Google — a@exemple.fr',
    config: buildGoogleConfig({ email: 'a@exemple.fr', refreshToken: 'refresh-a', services: ['gmail', 'calendar', 'sheets', 'docs', 'drive'], fullConsent: true }),
  });

  await t.test('ouvre tous les onglets dans la zone affichée, avec le repère de version de Google Drive', async () => {
    const loaded = await loadWorkbook(teamA.id, 'tableur-reel-0001');
    assert.equal(loaded.title, 'Suivi des mariages');
    assert.equal(loaded.revision, '2026-11-01T10:00:00.000Z');
    assert.equal(loaded.truncated, false);
    assert.deepEqual(loaded.workbook.sheets.g0!.cellData[0]![0], { v: 'Couple', t: 1, s: { bl: 1 } });
    const grid = calls.find((call) => call.url.includes('?ranges='))!;
    assert.match(decodeURIComponent(grid.url), /ranges='Feuille 1'!A1:Z1000/);
    assert.match(decodeURIComponent(grid.url), /includeGridData=true/);
  });

  await t.test('enregistre en une seule mise à jour et renvoie la nouvelle version', async () => {
    const loaded = await loadWorkbook(teamA.id, 'tableur-reel-0001');
    const edited = structuredClone(loaded.workbook);
    edited.sheets.g0!.cellData[1]![1] = { v: '12/06/2027' };
    calls.length = 0;
    const result = await saveWorkbook(teamA.id, payloadFromSnapshot(edited, {}, 'tableur-reel-0001', loaded.revision));
    assert.equal(result.revision, '2026-11-01T10:05:00.000Z');
    assert.deepEqual(result.sheets, [{ key: 'g0', sheetId: 0, rows: 2, columns: 2 }]);
    const batch = calls.filter((call) => call.url.endsWith(':batchUpdate'));
    assert.equal(batch.length, 1, 'une seule écriture, tout ou rien');
    const requests = (batch[0]!.body as { requests: Record<string, unknown>[] }).requests;
    const update = requests.find((request) => 'updateCells' in request) as { updateCells: { rows: { values: Record<string, unknown>[] }[] } };
    assert.deepEqual(update.updateCells.rows[1]!.values[1], { userEnteredValue: { stringValue: '12/06/2027' } });
    assert.ok(!requests.some((request) => 'deleteSheet' in request));
  });

  await t.test('modifié ailleurs depuis l’ouverture : rien n’est écrit', async () => {
    calls.length = 0;
    const stale = payloadFromSnapshot((await loadWorkbook(teamA.id, 'tableur-reel-0001')).workbook, {}, 'tableur-reel-0001', '2026-11-01T09:00:00.000Z');
    calls.length = 0;
    await assert.rejects(saveWorkbook(teamA.id, stale), WorkbookConflictError);
    assert.equal(calls.filter((call) => call.url.endsWith(':batchUpdate')).length, 0);
  });

  await t.test('un espace sans Google relié ne peut ni ouvrir ni écrire', async () => {
    await assert.rejects(loadWorkbook(teamB.id, 'tableur-reel-0001'), /Connectez Google/);
    const payload = payloadFromSnapshot((await loadWorkbook(teamA.id, 'tableur-reel-0001')).workbook, {}, 'tableur-reel-0001', null);
    calls.length = 0;
    await assert.rejects(saveWorkbook(teamB.id, payload), /Connectez Google/);
    assert.equal(calls.length, 0);
  });
});
