import assert from 'node:assert/strict';
import test from 'node:test';
import { eq } from 'drizzle-orm';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '@/lib/db/schema';
import { buildGoogleConfig } from '@/lib/google/destination';
import { ensureGoogleFiles } from '@/lib/google/provision';

// Un compte Google relié avant la création automatique du tableur et du document Aumatly : Sheets et Docs doivent
// devenir utilisables à la première ouverture, sans relancer la liaison, et sans toucher aux autres espaces.
test('tableur et document Aumatly créés pour un compte relié qui en manque', async (t) => {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  (globalThis as typeof globalThis & { __db?: unknown }).__db = database;

  const envNames = ['AUTH_SECRET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_TOKEN_URL'] as const;
  const previousEnv = Object.fromEntries(envNames.map((name) => [name, process.env[name]]));
  const previousFetch = globalThis.fetch;
  Object.assign(process.env, { AUTH_SECRET: 'google-files-test-secret-0000000000000', GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-secret' });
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

  const created: string[] = [];
  let refuse = false;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = init?.method ?? 'GET';
    if (url === 'https://oauth2.googleapis.com/token') return new Response(JSON.stringify({ access_token: 'access-token' }), { status: 200 });
    if (refuse) return new Response('{}', { status: 403 });
    if (method === 'POST' && url === 'https://sheets.googleapis.com/v4/spreadsheets') {
      created.push('sheet');
      await new Promise((resolve) => setTimeout(resolve, 20));
      return new Response(JSON.stringify({ spreadsheetId: `S-${created.length}` }), { status: 200 });
    }
    if (method === 'PUT' && url.startsWith('https://sheets.googleapis.com/v4/spreadsheets/')) return new Response('{}', { status: 200 });
    if (method === 'POST' && url === 'https://docs.googleapis.com/v1/documents') {
      created.push('doc');
      return new Response(JSON.stringify({ documentId: `D-${created.length}` }), { status: 200 });
    }
    throw new Error(`Requête Google inattendue : ${method} ${url}`);
  }) as typeof fetch;

  const [teamA, teamB] = await database.insert(schema.teams).values([{ name: 'Studio A' }, { name: 'Studio B' }]).returning();
  assert.ok(teamA && teamB);
  const [missing] = await database.insert(schema.destinations).values({
    teamId: teamA.id, kind: 'google', label: 'Google — a@exemple.fr',
    config: buildGoogleConfig({ email: 'a@exemple.fr', refreshToken: 'refresh-a', services: ['calendar', 'sheets', 'docs', 'drive'], calendarId: 'primary', fullConsent: true }),
  }).returning();
  const [otherTeam] = await database.insert(schema.destinations).values({
    teamId: teamB.id, kind: 'google', label: 'Google — b@exemple.fr',
    config: buildGoogleConfig({ email: 'b@exemple.fr', refreshToken: 'refresh-b', services: ['sheets', 'docs'] }),
  }).returning();
  assert.ok(missing && otherTeam);

  await t.test('crée une seule fois, même si deux pages s’ouvrent ensemble, et garde le reste de la liaison', async () => {
    await Promise.all([ensureGoogleFiles(teamA.id), ensureGoogleFiles(teamA.id)]);
    assert.deepEqual(created.sort(), ['doc', 'sheet']);
    const [row] = await database.select().from(schema.destinations).where(eq(schema.destinations.id, missing.id));
    assert.match(row!.config.spreadsheetId ?? '', /^S-/);
    assert.match(row!.config.documentId ?? '', /^D-/);
    assert.equal(row!.config.consent, 'complet');
    assert.equal(row!.config.calendarId, 'primary');
    assert.equal(row!.config.refreshTokenEnc, missing.config.refreshTokenEnc, 'jeton chiffré conservé');
    // Déjà créés : rien n'est recréé à l'ouverture suivante.
    await ensureGoogleFiles(teamA.id);
    assert.equal(created.length, 2);
  });

  await t.test('n’écrit jamais dans un autre espace', async () => {
    const [row] = await database.select().from(schema.destinations).where(eq(schema.destinations.id, otherTeam.id));
    assert.equal(row!.config.spreadsheetId, undefined);
    assert.equal(row!.config.documentId, undefined);
  });

  await t.test('Google refuse : aucune erreur levée, rien d’enregistré, nouvel essai à l’ouverture suivante', async () => {
    refuse = true;
    await ensureGoogleFiles(teamB.id);
    const [refused] = await database.select().from(schema.destinations).where(eq(schema.destinations.id, otherTeam.id));
    assert.equal(refused!.config.spreadsheetId, undefined);
    refuse = false;
    await ensureGoogleFiles(teamB.id);
    const [row] = await database.select().from(schema.destinations).where(eq(schema.destinations.id, otherTeam.id));
    assert.match(row!.config.spreadsheetId ?? '', /^S-/);
  });

  await t.test('compte à reconnecter : laissé tel quel', async () => {
    const [toRenew] = await database.insert(schema.destinations).values({
      teamId: teamB.id, kind: 'google', label: 'Google — c@exemple.fr',
      config: { ...buildGoogleConfig({ email: 'c@exemple.fr', refreshToken: 'refresh-c', services: ['sheets'] }), reconnect: 'true' },
    }).returning();
    const before = created.length;
    await ensureGoogleFiles(teamB.id);
    assert.equal(created.length, before);
    const [row] = await database.select().from(schema.destinations).where(eq(schema.destinations.id, toRenew!.id));
    assert.equal(row!.config.spreadsheetId, undefined);
  });
});
