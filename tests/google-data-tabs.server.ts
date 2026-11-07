import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { eq } from 'drizzle-orm';
import * as schema from '@/lib/db/schema';
import { buildGoogleConfig } from '@/lib/google/destination';
import { managedSheetIds, markSheetEditing, syncAllDataTabs, syncDataTabs } from '@/lib/google/data-sync';
import { PROTECTION_NOTE } from '@/lib/google/data-tabs';
import { FakeGoogleSheets } from './fixtures/fake-google-sheets';

// Onglets « Demandes » et « E-mails » du tableur Aumatly : Google est tenu en mémoire, la base est réelle (PGlite).
test('tableur Aumatly : les données des e-mails remplies automatiquement, une seule mise à jour, jamais chez un autre', async (t) => {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  (globalThis as typeof globalThis & { __db?: unknown }).__db = database;
  const envNames = ['AUTH_SECRET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_TOKEN_URL', 'BASE_URL'] as const;
  const previousEnv = Object.fromEntries(envNames.map((name) => [name, process.env[name]]));
  const previousFetch = globalThis.fetch;
  Object.assign(process.env, { AUTH_SECRET: 'google-data-tabs-test-secret-0000000000', GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-secret', BASE_URL: 'https://app.aumatly.test' });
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

  // Tableur créé avant la mise à jour automatique : l'onglet Demandes contient une ligne ajoutée à la main.
  const google = new FakeGoogleSheets('tableur-aumatly-a1', [
    { title: 'Demandes', sheetId: 0, rows: [['Reçue le', 'Couple'], ['2026-10-01', 'Note perso du prestataire']] },
    { title: 'Tarifs', sheetId: 1, rows: [['Prestation', 'Description', 'Prix HT (€)', 'Unité', 'TVA (%)']] },
    { title: 'Devis', sheetId: 2 },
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
  const [destination] = await database.insert(schema.destinations).values({
    teamId: teamA.id, kind: 'google', label: 'Google — a@exemple.fr',
    config: buildGoogleConfig({ email: 'a@exemple.fr', refreshToken: 'refresh-a', services: ['gmail', 'calendar', 'sheets', 'docs', 'drive'], spreadsheetId: 'tableur-aumatly-a1', fullConsent: true }),
  }).returning();
  assert.ok(destination);
  const [lead] = await database.insert(schema.leads).values({
    teamId: teamA.id, coupleName: 'Léa & Thomas', email: 'lea@exemple.fr', weddingDate: '2027-06-12', guests: 120, budget: 2500,
    source: 'mariages_net', message: 'Bonjour !', createdAt: new Date('2026-11-01T08:00:00Z'),
  }).returning();
  assert.ok(lead);
  await database.insert(schema.mailItems).values([
    { teamId: teamA.id, destinationId: destination.id, gmailId: 'msg-a-1', sender: 'Mariages.net <noreply@mariages.net>', subject: '=HYPERLINK("https://pirate.example")', receivedAt: new Date('2026-11-01T07:59:00Z'), category: 'demande', decidedBy: 'regle', reason: 'Expéditeur Mariages.net', leadId: lead.id, labeled: true },
    { teamId: teamA.id, destinationId: destination.id, gmailId: 'msg-a-2', sender: 'Banque <info@banque.fr>', subject: 'Relevé', receivedAt: new Date('2026-10-30T09:00:00Z'), category: 'administratif', decidedBy: 'ia', reason: 'Relevé bancaire', labeled: false },
  ]);
  // Données d'un autre espace : elles ne doivent jamais apparaître dans le tableur du studio A.
  await database.insert(schema.leads).values({ teamId: teamB.id, coupleName: 'Couple du studio B', source: 'manuel' });

  await t.test('premier passage : copie de sauvegarde de l’ancien onglet, puis Demandes et E-mails remplis en une mise à jour', async () => {
    const result = await syncDataTabs(teamA.id);
    assert.deepEqual(result, { status: 'written', leads: 1, mails: 2 });
    assert.equal(google.calls.filter((call) => call.url.endsWith(':batchUpdate')).length, 1, 'une seule écriture, tout ou rien');
    assert.deepEqual(google.values('Demandes (archive)'), [['Reçue le', 'Couple'], ['2026-10-01', 'Note perso du prestataire']], 'rien de ce qui avait été saisi n’est perdu');
    const leads = google.values('Demandes');
    assert.equal(leads[0]![1], 'Client', 'l’en-tête dit « Client »');
    assert.equal(leads.length, 2, 'l’ancienne ligne manuelle a quitté l’onglet géré');
    assert.equal(leads[1]![1], 'Léa & Thomas');
    assert.equal(leads[1]![4], 46550, 'date du mariage en vraie date de tableur');
    assert.equal(leads[1]![11], 'Ouvrir la fiche');
    const mails = google.values('E-mails');
    assert.deepEqual(mails.slice(1).map((row) => row[2]), ['=HYPERLINK("https://pirate.example")', 'Relevé'], 'le plus récent d’abord, objet gardé comme texte');
    assert.deepEqual(mails[1]!.slice(3, 8), ['Demande', 'Règle', 'Expéditeur Mariages.net', 'Posé', 'Léa & Thomas']);
    assert.ok(!JSON.stringify(google.sheets).includes('studio B'));
    assert.ok(google.sheet('Demandes')!.protectedRanges.some((range) => range.description === PROTECTION_NOTE));
    assert.equal(google.sheet('E-mails')!.index, 1, 'E-mails juste après Demandes');
    const ids = await managedSheetIds(teamA.id, 'tableur-aumatly-a1');
    assert.deepEqual(ids, [0, google.sheet('E-mails')!.sheetId]);
    assert.deepEqual(await managedSheetIds(teamB.id, 'tableur-aumatly-a1'), [], 'un autre espace n’a aucun onglet protégé ici');
  });

  await t.test('rien de nouveau : aucun appel à Google', async () => {
    google.calls.length = 0;
    assert.deepEqual(await syncDataTabs(teamA.id), { status: 'unchanged' });
    assert.equal(google.calls.length, 0);
  });

  await t.test('un nouvel e-mail trié : l’onglet E-mails est réécrit, sans nouvelle copie de sauvegarde', async () => {
    await database.insert(schema.mailItems).values({ teamId: teamA.id, destinationId: destination.id, gmailId: 'msg-a-3', sender: 'Paul <paul@exemple.fr>', subject: 'Question sur le devis', receivedAt: new Date('2026-11-01T12:00:00Z'), category: 'couple', decidedBy: 'ia', reason: 'Réponse d’un couple', labeled: true });
    google.calls.length = 0;
    assert.equal((await syncDataTabs(teamA.id)).status, 'written');
    assert.equal(google.values('E-mails')[1]![2], 'Question sur le devis');
    assert.equal(google.sheets.filter((sheet) => sheet.title.startsWith('Demandes (archive')).length, 1);
    assert.ok(!google.calls.some((call) => call.url.includes('/values/')), 'plus de lecture de l’ancien onglet');
  });

  await t.test('pendant une modification du tableur dans Aumatly, la mise à jour attend', async () => {
    await database.insert(schema.leads).values({ teamId: teamA.id, coupleName: 'Nina & Hugo', source: 'manuel' });
    assert.equal(await markSheetEditing(teamA.id, 'tableur-aumatly-a1'), true);
    assert.equal(await markSheetEditing(teamA.id, 'un-autre-tableur-0001'), false, 'un autre tableur ne retarde rien');
    google.calls.length = 0;
    assert.deepEqual(await syncDataTabs(teamA.id), { status: 'deferred' });
    assert.equal(google.calls.length, 0);
    assert.equal((await syncDataTabs(teamA.id, { force: true })).status, 'written', 'ouverture explicite : écrite quand même');
    assert.equal(google.values('Demandes').length, 3);
  });

  await t.test('Google refuse : rien n’est marqué comme écrit, l’erreur est gardée et réessayée', async () => {
    await database.update(schema.destinations).set({ config: { ...(await database.select().from(schema.destinations).where(eq(schema.destinations.id, destination.id)))[0]!.config, editingUntil: '' } }).where(eq(schema.destinations.id, destination.id));
    await database.insert(schema.leads).values({ teamId: teamA.id, coupleName: 'Emma & Jules', source: 'manuel' });
    google.failNext = 500;
    const failed = await syncDataTabs(teamA.id);
    assert.equal(failed.status, 'error');
    const [row] = await database.select().from(schema.destinations).where(eq(schema.destinations.id, destination.id));
    assert.match(row!.config.dataTabsError ?? '', /Google Sheets a répondu 500/);
    assert.equal((await syncDataTabs(teamA.id)).status, 'written');
    const [after] = await database.select().from(schema.destinations).where(eq(schema.destinations.id, destination.id));
    assert.equal(after!.config.dataTabsError, '');
  });

  await t.test('passage de fond : seuls les espaces dont le tableur existe, au plus toutes les deux minutes', async () => {
    const now = Date.now() + 10 * 60_000;
    const first = await syncAllDataTabs(now);
    assert.deepEqual(first.map((entry) => entry.teamId), [teamA.id]);
    assert.deepEqual(await syncAllDataTabs(now + 30_000), [], 'trop tôt : rien');
    assert.equal((await syncAllDataTabs(now + 3 * 60_000)).length, 1);
  });
});
