import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '@/lib/db/schema';
import { buildGoogleConfig } from '@/lib/google/destination';
import { runRefreshScan } from '@/lib/mailbox/run';
import { syncMailbox, type SyncDeps } from '@/lib/mailbox/sync';

const SECRET = 'secret-de-test-assez-long-pour-hkdf';

function fakeGmail(messages: { id: string; from: string; subject: string; text: string }[]) {
  const fn = (async (input: string | URL) => {
    const url = new URL(String(input));
    const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    if (url.hostname === 'oauth2.googleapis.com') return reply({ access_token: 'acces' });
    const path = url.pathname.replace('/gmail/v1/users/me', '');
    if (path === '/profile') return reply({ emailAddress: 'pro@gmail.com', historyId: '100' });
    if (path === '/messages') return reply({ messages: messages.map((m) => ({ id: m.id })) });
    if (path === '/history') return reply({ history: [], historyId: '200' });
    if (path === '/labels') return reply({ labels: [] });
    const get = path.match(/^\/messages\/(.+)$/);
    if (get) {
      const m = messages.find((x) => x.id === get[1])!;
      return reply({ id: m.id, threadId: `t-${m.id}`, internalDate: String(Date.now()), payload: { mimeType: 'text/plain', headers: [{ name: 'From', value: m.from }, { name: 'Subject', value: m.subject }], body: { data: Buffer.from(m.text).toString('base64url') } } });
    }
    return reply({ error: 'inconnu' }, 404);
  }) as typeof fetch;
  return fn;
}

test('runRefreshScan : scanne la boîte Gmail d’une équipe et renvoie un résumé', async (t) => {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  (globalThis as typeof globalThis & { __db?: unknown }).__db = database;
  t.after(async () => { await client.close(); });

  const [teamA, teamB] = await database.insert(schema.teams).values([{ name: 'Studio A' }, { name: 'Studio B' }]).returning();
  const config = buildGoogleConfig({ email: 'pro@gmail.com', refreshToken: 'durable', services: ['gmail'] }, SECRET);
  const [dest] = await database.insert(schema.destinations).values({ teamId: teamA.id, kind: 'google', label: 'Google', config }).returning();

  const gmail = fakeGmail([{ id: 'm1', from: 'Mariages.net <notifications@mariages.net>', subject: 'Nouvelle demande', text: 'Nom : Léa' }]);
  const deps: SyncDeps = { fetch: gmail, secret: SECRET, credentials: { clientId: 'id', clientSecret: 's' }, classify: () => null, handlers: { ingest: async () => ({ leadId: null }) } };

  const summary = await runRefreshScan(teamA.id, deps);
  assert.equal(summary.destinations, 1);
  assert.equal(summary.read, 1);
  assert.equal(summary.leads, 0);
  assert.deepEqual(summary.errors, []);

  // Isolation : une autre équipe n’a aucune boîte à scanner.
  const empty = await runRefreshScan(teamB.id, deps);
  assert.equal(empty.destinations, 0);
});