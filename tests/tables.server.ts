import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { and, eq } from 'drizzle-orm';
import * as schema from '@/lib/db/schema';
import { buildGoogleConfig } from '@/lib/google/destination';
import { GoogleConnectionError } from '@/lib/google/connection';
import {
  MANAGED_WARNING, TableError, acceptProposal, createTable, createTemplate, declineProposal, deleteTemplate, listTables, listTemplates,
  managedTableSheetIds, prefillSources, renameTable, sourceRows, syncManagedTables, tableProposals, trashTable,
} from '@/lib/sheets/tables';
import { FakeGoogleSheets } from './fixtures/fake-google-sheets';

const FOLDER = 'application/vnd.google-apps.folder';
const SHEET = 'application/vnd.google-apps.spreadsheet';

/** Google Drive tenu en mémoire : dossiers, création de tableaux (chacun un classeur réel en mémoire), renommage, corbeille. */
class FakeDrive {
  files = new Map<string, { id: string; name: string; mimeType: string; parents: string[]; trashed: boolean; modifiedTime: string }>();
  sheets = new Map<string, FakeGoogleSheets>();
  calls: { method: string; url: string; body?: Record<string, unknown> }[] = [];
  private next = 1;

  add(id: string, name: string, tabs: { title: string; sheetId: number }[] = [{ title: 'Feuille 1', sheetId: 0 }]) {
    this.files.set(id, { id, name, mimeType: SHEET, parents: [], trashed: false, modifiedTime: '2026-11-01T10:00:00.000Z' });
    const sheet = new FakeGoogleSheets(id, tabs);
    this.sheets.set(id, sheet);
    return sheet;
  }

  handle(url: string, init?: RequestInit): Response | null {
    const method = init?.method ?? 'GET';
    const text = typeof init?.body === 'string' ? init.body : '';
    const body = text.startsWith('{') ? JSON.parse(text) as Record<string, any> : undefined;
    if (url.startsWith('https://www.googleapis.com/drive/v3/files')) {
      const parsed = new URL(url);
      this.calls.push({ method, url, body });
      if (parsed.pathname === '/drive/v3/files' && method === 'GET') {
        const q = parsed.searchParams.get('q') ?? '';
        const wanted = q.includes(FOLDER) ? FOLDER : q.includes(SHEET) ? SHEET : null;
        const files = [...this.files.values()].filter((file) => !file.trashed && (!wanted || file.mimeType === wanted));
        return Response.json({ files: files.map((file) => ({ ...file, ownedByMe: true, lastModifyingUser: { displayName: 'Camille', me: true } })) });
      }
      if (parsed.pathname === '/drive/v3/files' && method === 'POST') {
        const id = `cree-${String(this.next++).padStart(4, '0')}-drive-aumatly`;
        const file = { id, name: String(body?.name ?? ''), mimeType: String(body?.mimeType ?? ''), parents: (body?.parents as string[]) ?? [], trashed: false, modifiedTime: new Date().toISOString() };
        this.files.set(id, file);
        if (file.mimeType === SHEET) this.sheets.set(id, new FakeGoogleSheets(id, [{ title: 'Feuille 1', sheetId: 0 }]));
        return Response.json(file);
      }
      const one = /^\/drive\/v3\/files\/([^/]+)$/.exec(parsed.pathname);
      if (one && method === 'PATCH') {
        const file = this.files.get(decodeURIComponent(one[1]!));
        if (!file) return new Response('{}', { status: 404 });
        if (typeof body?.name === 'string') file.name = body.name;
        if (body?.trashed === true) file.trashed = true;
        return Response.json(file);
      }
    }
    for (const sheet of this.sheets.values()) {
      const handled = sheet.handle(url, init);
      if (handled) return handled;
    }
    return null;
  }

  /** Classeur créé le plus récemment. */
  last() { return [...this.sheets.values()].at(-1)!; }
}

// Tableaux : la base est réelle (PGlite), Google Drive et Sheets sont tenus en mémoire.
test('tableaux : nouveau tableau vide ou prérempli, propositions validées, mise à jour, jamais chez un autre', async (t) => {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  (globalThis as typeof globalThis & { __db?: unknown }).__db = database;
  const envNames = ['AUTH_SECRET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_TOKEN_URL', 'BASE_URL'] as const;
  const previousEnv = Object.fromEntries(envNames.map((name) => [name, process.env[name]]));
  const previousFetch = globalThis.fetch;
  Object.assign(process.env, { AUTH_SECRET: 'tables-test-secret-000000000000000000', GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-secret', BASE_URL: 'https://app.aumatly.test' });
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

  const drive = new FakeDrive();
  // Le tableur Aumatly d'origine (tarifs, devis) existe déjà dans le Drive du studio A.
  drive.add('tableur-aumatly-a1', 'Aumatly — Entreprise', [{ title: 'Tarifs', sheetId: 1 }]);
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url === 'https://oauth2.googleapis.com/token') return Response.json({ access_token: 'access-token' });
    const handled = drive.handle(url, init);
    if (handled) return handled;
    throw new Error(`Requête Google inattendue : ${init?.method ?? 'GET'} ${url}`);
  }) as typeof fetch;

  const [teamA, teamB] = await database.insert(schema.teams).values([{ name: 'Studio A' }, { name: 'Studio B' }]).returning();
  assert.ok(teamA && teamB);
  await database.insert(schema.destinations).values({
    teamId: teamA.id, kind: 'google', label: 'Google — a@exemple.fr',
    config: buildGoogleConfig({ email: 'a@exemple.fr', refreshToken: 'refresh-a', services: ['gmail', 'calendar', 'sheets', 'docs', 'drive'], spreadsheetId: 'tableur-aumatly-a1', fullConsent: true }),
  });
  const leadsA = await database.insert(schema.leads).values([
    { teamId: teamA.id, coupleName: 'Léa & Thomas', email: 'lea@exemple.fr', weddingDate: '2027-06-12', guests: 120, budget: 2500, location: 'Domaine de Rochevieille', source: 'mariages_net', lastContactAt: new Date('2026-11-02T09:30:00Z') },
    { teamId: teamA.id, coupleName: '=HYPERLINK("https://pirate.example")', status: 'devis', source: 'manuel' },
    { teamId: teamA.id, coupleName: 'Emma & Jules', status: 'gagne', weddingDate: '2027-09-04', source: 'manuel' },
    { teamId: teamA.id, coupleName: 'Paul & Zoé', status: 'perdu', source: 'manuel' },
  ]).returning();
  await database.insert(schema.quotes).values({
    teamId: teamA.id, leadId: leadsA[0]!.id, lines: [], subtotalCents: 100_000, taxCents: 20_000, totalCents: 120_000, validUntil: '2026-12-31', status: 'ENVOYÉ',
  });
  await database.insert(schema.priceItems).values([
    { teamId: teamA.id, name: 'Reportage photo', category: 'Photo', priceCents: 120_050, unit: 'forfait', vatRate: 20, durationMinutes: 480 },
    { teamId: teamA.id, name: 'Album', category: 'Tirages', priceCents: 15_000, unit: 'pièce', vatRate: 20 },
    { teamId: teamA.id, name: 'Séance engagement', category: 'Photo', priceCents: 30_000, unit: 'séance', vatRate: 20, durationMinutes: 90 },
  ]);
  // Données d'un autre espace : jamais dans les tableaux du studio A.
  await database.insert(schema.leads).values([{ teamId: teamB.id, coupleName: 'Client du studio B', source: 'manuel' }, { teamId: teamB.id, coupleName: 'Autre client B', source: 'manuel' }, { teamId: teamB.id, coupleName: 'Troisième B', source: 'manuel' }]);

  await t.test('les données d’une source : celles de l’espace seulement, en valeurs brutes', async () => {
    const rows = await sourceRows(teamA.id, 'clients');
    assert.equal(rows.length, 4, 'tous les clients du studio A, perdus compris');
    assert.ok(!JSON.stringify(rows).includes('studio B'));
    const injected = rows.find((row) => JSON.stringify(row).includes('HYPERLINK'))!;
    assert.deepEqual(injected[0], { text: '=HYPERLINK("https://pirate.example")' }, 'gardé comme texte, jamais comme formule');
    assert.deepEqual((await sourceRows(teamB.id, 'prestations')), []);
  });

  await t.test('Aumatly propose seulement ce qui a assez de données, rien n’est créé sans validation', async () => {
    const proposals = await tableProposals(teamA.id);
    assert.deepEqual(proposals.map((proposal) => [proposal.source, proposal.countLabel]), [['clients', '3 clients'], ['prestations', '3 prestations']], 'les clients perdus ne comptent pas ; un seul devis ne suffit pas');
    assert.equal(drive.calls.length, 0, 'aucun appel à Google pour proposer');
    assert.deepEqual((await tableProposals(teamB.id)).map((proposal) => proposal.source), ['clients'], 'chaque espace compte ses propres données');
    const sources = await prefillSources(teamA.id);
    assert.deepEqual(sources.map((source) => [source.source, source.count]), [['clients', 3], ['devis', 1], ['prestations', 3], ['taches', 0]]);
  });

  let clientsTable = '';
  await t.test('« Créer le tableau » : rempli, onglet protégé par un avertissement, tenu à jour ; un double clic n’en crée qu’un', async () => {
    const [first, second] = await Promise.all([acceptProposal(teamA.id, 'clients'), acceptProposal(teamA.id, 'clients')]);
    assert.equal(first, second);
    clientsTable = first;
    const file = drive.files.get(clientsTable)!;
    assert.equal(file.name, 'Suivi des clients');
    assert.equal(drive.files.get(file.parents[0]!)?.name, 'Aumatly', 'rangé dans le dossier Aumatly du Drive');
    const sheet = drive.sheets.get(clientsTable)!;
    const values = sheet.values('Clients');
    assert.equal(values[0]![0], 'Client');
    assert.equal(values[0]![9], 'Fiche Aumatly');
    assert.equal(values.length, 5);
    const lea = values.find((row) => row[0] === 'Léa & Thomas')!;
    assert.equal(lea[1], 46550, 'date de l’événement en vraie date de tableur');
    assert.equal(lea[3], 120);
    assert.equal(lea[9], 'Ouvrir la fiche');
    assert.ok(sheet.sheet('Clients')!.protectedRanges.some((range) => range.description === MANAGED_WARNING));
    assert.deepEqual(await managedTableSheetIds(teamA.id, clientsTable), [0]);
    assert.deepEqual(await managedTableSheetIds(teamB.id, clientsTable), [], 'un autre espace n’a rien de protégé ici');
    assert.deepEqual((await tableProposals(teamA.id)).map((proposal) => proposal.source), ['prestations'], 'la proposition acceptée ne revient pas');
  });

  await t.test('« Non merci » : la proposition ne revient pas', async () => {
    await declineProposal(teamA.id, 'prestations');
    await declineProposal(teamA.id, 'prestations');
    assert.deepEqual(await tableProposals(teamA.id), []);
  });

  await t.test('tenu à jour : rien de nouveau, aucun appel ; un nouveau client, l’onglet est réécrit', async () => {
    drive.calls.length = 0;
    const sheet = drive.sheets.get(clientsTable)!;
    sheet.calls.length = 0;
    assert.deepEqual(await syncManagedTables(teamA.id), { written: 0, errors: 0 });
    assert.equal(sheet.calls.length, 0);
    await database.insert(schema.leads).values({ teamId: teamA.id, coupleName: 'Nina & Hugo', source: 'manuel' });
    assert.deepEqual(await syncManagedTables(teamA.id), { written: 1, errors: 0 });
    assert.ok(sheet.values('Clients').some((row) => row[0] === 'Nina & Hugo'));
    assert.equal(sheet.sheet('Clients')!.protectedRanges.filter((range) => range.description === MANAGED_WARNING).length, 1, 'l’avertissement n’est pas posé deux fois');
  });

  await t.test('un onglet tenu par Aumatly supprimé dans Google Sheets est recréé à la mise à jour suivante', async () => {
    const sheet = drive.sheets.get(clientsTable)!;
    sheet.sheets = sheet.sheets.filter((tab) => tab.title !== 'Clients');
    sheet.sheets.push({ sheetId: 44, title: 'Mes notes', index: 0, rowCount: 100, columnCount: 26, grid: [['à garder']], protectedRanges: [] });
    assert.equal((await syncManagedTables(teamA.id, { force: true })).written, 1);
    assert.equal(sheet.values('Clients')[0]![0], 'Client');
    assert.deepEqual(sheet.values('Mes notes'), [['à garder']], 'les onglets du prestataire restent intacts');
    const [ids] = [await managedTableSheetIds(teamA.id, clientsTable)];
    assert.equal(ids.length, 1);
    assert.notEqual(ids[0], 0);
  });

  await t.test('+ Nouveau tableau : vide, depuis une source sans suivi, ou depuis un modèle', async () => {
    const blank = await createTable(teamA.id, { name: 'Brouillon', prefill: { kind: 'vide' } });
    assert.deepEqual(drive.sheets.get(blank)!.values('Feuille 1'), [], 'vide : rien n’est écrit');
    assert.deepEqual(await managedTableSheetIds(teamA.id, blank), []);

    const prices = await createTable(teamA.id, { name: 'Mes prix', prefill: { kind: 'source', source: 'prestations', keepUpdated: false } });
    const priceSheet = drive.sheets.get(prices)!;
    const rows = priceSheet.values('Prestations');
    assert.deepEqual(rows[0], ['Prestation', 'Catégorie', 'Prix HT (€)', 'Unité', 'TVA (%)', 'Durée', 'Description', 'Formules', 'Options', 'Conditions']);
    assert.deepEqual(rows.find((row) => row[0] === 'Reportage photo'), ['Reportage photo', 'Photo', 1200.5, 'forfait', 20, '8 h']);
    assert.equal(priceSheet.sheet('Prestations')!.protectedRanges.length, 0, 'pas tenu à jour : pas d’avertissement');
    assert.deepEqual(await managedTableSheetIds(teamA.id, prices), []);

    const template = await createTemplate(teamA.id, { name: 'Plan de table', columns: 'Table\nInvité, Menu ;  Allergies\ninvité' });
    assert.deepEqual(template.columns, ['Table', 'Invité', 'Menu', 'Allergies'], 'sans doublon ni vide');
    const seating = await createTable(teamA.id, { name: 'Plan de table — Léa & Thomas', prefill: { kind: 'modele', templateId: template.id } });
    const seatingSheet = drive.sheets.get(seating)!;
    assert.deepEqual(seatingSheet.values('Feuille 1'), [['Table', 'Invité', 'Menu', 'Allergies']]);
    assert.equal(seatingSheet.sheet('Feuille 1')!.columnCount, 26, 'de la place pour d’autres colonnes');

    await assert.rejects(createTable(teamA.id, { name: '   ', prefill: { kind: 'vide' } }), TableError);
    await assert.rejects(createTable(teamA.id, { name: 'Ailleurs', prefill: { kind: 'modele', templateId: 999_999 } }), /n’existe plus/);
    await assert.rejects(createTable(teamB.id, { name: 'Sans Google', prefill: { kind: 'vide' } }), GoogleConnectionError, 'un espace sans Google ne crée rien');
  });

  await t.test('modèles : propres à chaque espace', async () => {
    const [template] = await listTemplates(teamA.id);
    assert.ok(template);
    assert.deepEqual(await listTemplates(teamB.id), []);
    await deleteTemplate(teamB.id, template.id);
    assert.equal((await listTemplates(teamA.id)).length, 1, 'un autre espace ne supprime pas les modèles du studio A');
    await assert.rejects(createTemplate(teamA.id, { name: 'Vide', columns: ' , ; ' }), /au moins une colonne/);
    await assert.rejects(createTable(teamB.id, { name: 'Copie', prefill: { kind: 'modele', templateId: template.id } }), /n’existe plus/);
    await deleteTemplate(teamA.id, template.id);
    assert.deepEqual(await listTemplates(teamA.id), []);
  });

  await t.test('la liste : les tableaux du Drive comme des fichiers, ceux d’Aumatly signalés', async () => {
    // Index du Drive jamais lu : la liste vient directement de Google Drive.
    const live = await listTables(teamA.id);
    assert.equal(live.linked, true);
    assert.ok(live.tables.some((table) => table.id === 'tableur-aumatly-a1' && table.aumatly));
    assert.equal(live.tables.find((table) => table.id === clientsTable)?.managed?.source, 'clients');
    // Index lu : la liste s'affiche depuis l'index, sans appel à Google.
    await database.insert(schema.driveSyncState).values({ teamId: teamA.id, lastSyncAt: new Date(), format: 2 });
    drive.calls.length = 0;
    const indexed = await listTables(teamA.id);
    assert.equal(drive.calls.length, 0);
    const names = indexed.tables.map((table) => table.name);
    assert.ok(names.includes('Brouillon') && names.includes('Mes prix'), 'les tableaux créés dans Aumatly sont dans l’index');
    assert.ok(indexed.tables.some((table) => table.id === clientsTable && table.managed?.source === 'clients'), 'un tableau tenu à jour figure même s’il n’est pas encore indexé');
    assert.deepEqual(await listTables(teamB.id), { linked: false, tables: [], notice: null });
  });

  await t.test('renommer et supprimer : dans Google Drive, après vérification ; le tableur Aumatly reste', async () => {
    await renameTable(teamA.id, clientsTable, 'Clients 2027');
    assert.equal(drive.files.get(clientsTable)!.name, 'Clients 2027');
    const [managed] = await database.select().from(schema.managedSpreadsheets).where(eq(schema.managedSpreadsheets.spreadsheetId, clientsTable));
    assert.equal(managed?.title, 'Clients 2027');
    await assert.rejects(renameTable(teamA.id, clientsTable, ''), TableError);

    await assert.rejects(trashTable(teamA.id, 'tableur-aumatly-a1'), /ne se supprime pas/);
    assert.equal(drive.files.get('tableur-aumatly-a1')!.trashed, false);
    await assert.rejects(trashTable(teamB.id, clientsTable), GoogleConnectionError, 'un autre espace ne touche pas à ce tableau');
    assert.equal(drive.files.get(clientsTable)!.trashed, false);

    await trashTable(teamA.id, clientsTable);
    assert.equal(drive.files.get(clientsTable)!.trashed, true, 'dans la corbeille, pas effacé');
    assert.deepEqual(await managedTableSheetIds(teamA.id, clientsTable), []);
    assert.deepEqual(await tableProposals(teamA.id), [], 'supprimé : Aumatly ne repropose pas de le recréer');
    assert.ok(!(await listTables(teamA.id)).tables.some((table) => table.id === clientsTable));
  });

  await t.test('un tableau tenu à jour supprimé dans Google Drive cesse d’être mis à jour, sans erreur répétée', async () => {
    const id = await createTable(teamA.id, { name: 'Devis', prefill: { kind: 'source', source: 'devis', keepUpdated: true } });
    const sheet = drive.sheets.get(id)!;
    await database.insert(schema.quotes).values({ teamId: teamA.id, leadId: leadsA[2]!.id, lines: [], subtotalCents: 50_000, taxCents: 10_000, totalCents: 60_000, validUntil: '2027-01-31' });
    sheet.failNext = 404;
    assert.deepEqual(await syncManagedTables(teamA.id), { written: 0, errors: 1 });
    const rows = await database.select().from(schema.managedSpreadsheets).where(and(eq(schema.managedSpreadsheets.teamId, teamA.id), eq(schema.managedSpreadsheets.source, 'devis')));
    assert.deepEqual(rows.map((row) => row.status), ['refuse']);
    assert.deepEqual(await syncManagedTables(teamA.id), { written: 0, errors: 0 });
  });

  await t.test('Google refuse une mise à jour : l’erreur est gardée et la mise à jour réessayée', async () => {
    const id = await createTable(teamA.id, { name: 'Clients bis', prefill: { kind: 'source', source: 'clients', keepUpdated: true } });
    const sheet = drive.sheets.get(id)!;
    await database.insert(schema.leads).values({ teamId: teamA.id, coupleName: 'Inès & Malo', source: 'manuel' });
    sheet.failNext = 500;
    assert.deepEqual(await syncManagedTables(teamA.id), { written: 0, errors: 1 });
    const [row] = await database.select().from(schema.managedSpreadsheets).where(eq(schema.managedSpreadsheets.spreadsheetId, id));
    assert.match(row!.lastError ?? '', /500/);
    assert.ok(!sheet.values('Clients').some((line) => line[0] === 'Inès & Malo'));
    assert.deepEqual(await syncManagedTables(teamA.id), { written: 1, errors: 0 });
    assert.ok(sheet.values('Clients').some((line) => line[0] === 'Inès & Malo'));
    const [after] = await database.select().from(schema.managedSpreadsheets).where(eq(schema.managedSpreadsheets.spreadsheetId, id));
    assert.equal(after!.lastError, null);
  });
});
