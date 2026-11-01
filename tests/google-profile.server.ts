import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { eq } from 'drizzle-orm';
import * as schema from '@/lib/db/schema';
import { buildGoogleConfig } from '@/lib/google/destination';
import { ensureGoogleProfile, fetchGoogleProfile, saveGoogleProfile, sizedPhoto } from '@/lib/google/profile';

// Photo de profil Google en bas du menu : lue dans Drive (déjà accordé), jamais une adresse quelconque.
test('profil Google : la photo du compte relié remplace les initiales', async (t) => {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  (globalThis as typeof globalThis & { __db?: unknown }).__db = database;
  const envNames = ['AUTH_SECRET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_TOKEN_URL'] as const;
  const previousEnv = Object.fromEntries(envNames.map((name) => [name, process.env[name]]));
  const previousFetch = globalThis.fetch;
  Object.assign(process.env, { AUTH_SECRET: 'google-profile-test-secret-00000000000000', GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-secret' });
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

  const about = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

  await t.test('lecture : photo d’une adresse Google seulement, au bon format', async () => {
    assert.deepEqual(
      await fetchGoogleProfile('jeton', about({ user: { displayName: ' Axel Blaze ', photoLink: 'https://lh3.googleusercontent.com/a/ACg8ocL-photo_Id=s64' } })),
      { name: 'Axel Blaze', photo: 'https://lh3.googleusercontent.com/a/ACg8ocL-photo_Id=s96-c' },
    );
    assert.deepEqual(await fetchGoogleProfile('jeton', about({ user: { displayName: 'X', photoLink: 'https://pirate.example/photo.png' } })), { name: 'X', photo: null });
    assert.deepEqual(await fetchGoogleProfile('jeton', about({ user: { photoLink: 'javascript:alert(1)' } })), { name: null, photo: null });
    assert.equal(await fetchGoogleProfile('jeton', about({}, 401)), null);
    assert.equal(sizedPhoto('https://lh3.googleusercontent.com/a/abc'), 'https://lh3.googleusercontent.com/a/abc=s96-c');
  });

  const [team, other] = await database.insert(schema.teams).values([{ name: 'Studio A' }, { name: 'Studio B' }]).returning();
  const [user] = await database.insert(schema.users).values({ email: 'axel@exemple.fr', name: '' }).returning();
  assert.ok(team && other && user);

  await t.test('enregistrement : photo retenue, nom repris seulement s’il manque', async () => {
    await saveGoogleProfile(user.id, { name: 'Axel Blaze', photo: 'https://lh3.googleusercontent.com/a/one=s96-c' });
    let [row] = await database.select().from(schema.users).where(eq(schema.users.id, user.id));
    assert.deepEqual([row!.name, row!.image], ['Axel Blaze', 'https://lh3.googleusercontent.com/a/one=s96-c']);
    await saveGoogleProfile(user.id, { name: 'Autre nom', photo: 'https://lh3.googleusercontent.com/a/two=s96-c' });
    [row] = await database.select().from(schema.users).where(eq(schema.users.id, user.id));
    assert.deepEqual([row!.name, row!.image], ['Axel Blaze', 'https://lh3.googleusercontent.com/a/two=s96-c'], 'le nom saisi n’est jamais remplacé');
  });

  await t.test('compte relié avant cette fonction : la photo est récupérée une fois, avec le compte de l’espace', async () => {
    const calls: string[] = [];
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      calls.push(url);
      if (url === 'https://oauth2.googleapis.com/token') return Response.json({ access_token: 'access-token' });
      if (url.startsWith('https://www.googleapis.com/drive/v3/about')) return Response.json({ user: { displayName: 'Axel', photoLink: 'https://lh3.googleusercontent.com/a/linked=s64' } });
      throw new Error(`Requête inattendue : ${url}`);
    }) as typeof fetch;
    const [fresh] = await database.insert(schema.users).values({ email: 'bea@exemple.fr', name: 'Béa' }).returning();
    assert.ok(fresh);
    // Aucun compte Google dans l'espace B : rien n'est demandé à Google.
    await ensureGoogleProfile({ id: fresh.id, email: fresh.email, image: null }, other.id);
    assert.equal(calls.length, 0);
    await database.insert(schema.destinations).values({
      teamId: team.id, kind: 'google', label: 'Google — bea@exemple.fr',
      config: buildGoogleConfig({ email: 'bea@exemple.fr', refreshToken: 'refresh-bea', services: ['gmail', 'calendar', 'sheets', 'docs', 'drive'], fullConsent: true }),
    });
    const [again] = await database.insert(schema.users).values({ email: 'chloe@exemple.fr', name: 'Chloé' }).returning();
    await ensureGoogleProfile({ id: again!.id, email: again!.email, image: null }, team.id);
    const [row] = await database.select().from(schema.users).where(eq(schema.users.id, again!.id));
    assert.equal(row!.image, 'https://lh3.googleusercontent.com/a/linked=s96-c');
    calls.length = 0;
    await ensureGoogleProfile({ id: again!.id, email: again!.email, image: null }, team.id);
    assert.equal(calls.length, 0, 'pas de nouvelle tentative dans les dix minutes');
    await ensureGoogleProfile({ id: user.id, email: user.email, image: 'https://lh3.googleusercontent.com/a/two=s96-c' }, team.id);
    assert.equal(calls.length, 0, 'photo déjà là : rien à faire');
  });
});
