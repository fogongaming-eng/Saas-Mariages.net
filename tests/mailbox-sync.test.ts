/**
 * Synchronisation Gmail sur une vraie base (PGlite) et un faux Gmail : tri, libellés, demandes créées,
 * reprise sans doublon, isolation entre prestataires, autorisation retirée.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { eq } from 'drizzle-orm';
import * as schema from '../lib/db/schema';
import { buildGoogleConfig } from '../lib/google/destination';
import { syncMailbox, type SyncDeps } from '../lib/mailbox/sync';

const SECRET = 'secret-de-test-assez-long-pour-hkdf';
const b64 = (text: string) => Buffer.from(text).toString('base64url');

type FakeMessage = { id: string; from: string; subject: string; text: string; headers?: Record<string, string> };

function fakeGmail(messages: FakeMessage[], options: { revoked?: boolean; historyGone?: boolean } = {}) {
  const labels: { id: string; name: string }[] = [];
  const applied: Record<string, string[]> = {};
  const counts = { get: 0, createLabel: 0 };
  let added: string[] = [];
  const fn = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    if (url.hostname === 'oauth2.googleapis.com') return options.revoked ? reply({ error: 'invalid_grant' }, 400) : reply({ access_token: 'acces' });
    const path = url.pathname.replace('/gmail/v1/users/me', '');
    if (path === '/profile') return reply({ emailAddress: 'pro@gmail.com', historyId: '100' });
    if (path === '/messages' && (init?.method ?? 'GET') === 'GET') return reply({ messages: messages.map((m) => ({ id: m.id })) });
    if (path === '/history') return options.historyGone ? reply({}, 404) : reply({ history: added.map((id) => ({ messagesAdded: [{ message: { id } }] })), historyId: '200' });
    if (path === '/labels' && init?.method === 'POST') {
      counts.createLabel++;
      const label = { id: `L${labels.length + 1}`, name: JSON.parse(String(init.body)).name };
      labels.push(label);
      return reply(label);
    }
    if (path === '/labels') return reply({ labels });
    const modify = path.match(/^\/messages\/(.+)\/modify$/);
    if (modify) { applied[modify[1]!] = JSON.parse(String(init!.body)).addLabelIds; return reply({}); }
    const get = path.match(/^\/messages\/(.+)$/);
    if (get) {
      counts.get++;
      const m = messages.find((x) => x.id === get[1])!;
      const headers = [{ name: 'From', value: m.from }, { name: 'Subject', value: m.subject }, { name: 'Message-ID', value: `<${m.id}@test>` },
        ...Object.entries(m.headers ?? {}).map(([name, value]) => ({ name, value }))];
      return reply({ id: m.id, threadId: `t-${m.id}`, internalDate: String(Date.now()), payload: { mimeType: 'text/plain', headers, body: { data: b64(m.text) } } });
    }
    return reply({ error: 'inconnu' }, 404);
  }) as typeof fetch;
  return Object.assign(fn, { labels, applied, counts, addLater: (ids: string[]) => { added = ids; } });
}

async function setup() {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: './lib/db/migrations' });
  const [a] = await db.insert(schema.teams).values({ name: 'Studio A' }).returning();
  const [b] = await db.insert(schema.teams).values({ name: 'Studio B' }).returning();
  const config = buildGoogleConfig({ email: 'pro@gmail.com', refreshToken: 'durable', services: ['gmail'] }, SECRET);
  const [dest] = await db.insert(schema.destinations).values({ teamId: a!.id, kind: 'google', label: 'Google', config }).returning();
  return { db, teamA: a!.id, teamB: b!.id, destId: dest!.id };
}

const MESSAGES: FakeMessage[] = [
  { id: 'm3', from: 'Promo <newsletter@boutique.fr>', subject: '-50 % ce week-end', text: 'Soldes', headers: { 'List-Unsubscribe': '<mailto:x>' } },
  { id: 'm2', from: 'Banque <contact@banque.fr>', subject: 'Votre facture d’octobre', text: 'Montant dû' },
  { id: 'm1', from: 'Mariages.net <notifications@mariages.net>', subject: 'Nouvelle demande de Léa & Tom', text: 'Nom : Léa & Tom\nE-mail : lea@gmail.com\nDate du mariage : 12 juin 2027' },
];

function deps(fetchFn: typeof fetch, created: { teamId: number; id: string }[] = []): SyncDeps {
  return {
    fetch: fetchFn, secret: SECRET, credentials: { clientId: 'id', clientSecret: 's' }, classify: () => null,
    handlers: { ingest: async (teamId, message) => { created.push({ teamId, id: message.id }); return { leadId: null }; } },
  };
}

test('première synchronisation : tout est trié et libellé, la demande part dans Aumatly', async () => {
  const { db, teamA, destId } = await setup();
  const gmail = fakeGmail(MESSAGES);
  const created: { teamId: number; id: string }[] = [];
  const stats = await syncMailbox(db, teamA, destId, deps(gmail, created));
  assert.equal(stats.status, 'operationnelle');
  assert.deepEqual(stats.sorted, { demande: 1, administratif: 1, publicite: 1 });
  assert.deepEqual(created, [{ teamId: teamA, id: 'm1' }]);
  assert.equal(gmail.labels.length, 5, 'les 5 libellés Aumatly sont créés');
  assert.deepEqual(Object.keys(gmail.applied).sort(), ['m1', 'm2', 'm3']);
  const items = await db.select().from(schema.mailItems).where(eq(schema.mailItems.teamId, teamA));
  assert.equal(items.length, 3);
  assert.ok(items.every((i) => i.labeled && i.decidedBy === 'regle'));
  const [sync] = await db.select().from(schema.mailboxSyncs);
  assert.equal(sync!.historyId, '100');
});

test('relancer la synchronisation ne retraite rien et ne recrée pas les libellés', async () => {
  const { db, teamA, destId } = await setup();
  const gmail = fakeGmail(MESSAGES);
  await syncMailbox(db, teamA, destId, deps(gmail));
  const gets = gmail.counts.get;
  gmail.addLater([]);
  const again = await syncMailbox(db, teamA, destId, deps(gmail));
  assert.equal(again.read, 0);
  assert.equal(gmail.counts.get, gets);
  assert.equal(gmail.counts.createLabel, 5);
});

test('reprise : seuls les nouveaux messages sont lus ; point de reprise oublié par Gmail = relecture sans doublon', async () => {
  const { db, teamA, destId } = await setup();
  const messages = [...MESSAGES];
  const gmail = fakeGmail(messages);
  await syncMailbox(db, teamA, destId, deps(gmail));
  messages.push({ id: 'm4', from: 'Léa <lea@gmail.com>', subject: 'Re: votre réponse', text: 'Merci !' });
  gmail.addLater(['m4']);
  const next = await syncMailbox(db, teamA, destId, deps(gmail));
  assert.equal(next.read, 1);
  const gone = fakeGmail(messages, { historyGone: true });
  const replay = await syncMailbox(db, teamA, destId, deps(gone));
  assert.equal(replay.read, 0);
  assert.equal(replay.skipped, 4);
});

test('isolation : une autre équipe ne peut pas synchroniser cette boîte', async () => {
  const { db, teamB, destId } = await setup();
  const stats = await syncMailbox(db, teamB, destId, deps(fakeGmail(MESSAGES)));
  assert.equal(stats.status, 'non_connecte');
  assert.equal((await db.select().from(schema.mailItems)).length, 0);
});

test('autorisation retirée chez Google : « à reconnecter », rien n’est lu', async () => {
  const { db, teamA, destId } = await setup();
  const stats = await syncMailbox(db, teamA, destId, deps(fakeGmail(MESSAGES, { revoked: true })));
  assert.equal(stats.status, 'a_reconnecter');
  const [dest] = await db.select().from(schema.destinations).where(eq(schema.destinations.id, destId));
  assert.equal((dest!.config as Record<string, string>).reconnect, 'true');
  const [sync] = await db.select().from(schema.mailboxSyncs);
  assert.equal(sync!.status, 'a_reconnecter');
});

test('sans Gmail coché, aucune lecture de la boîte', async () => {
  const { db, teamA } = await setup();
  const config = buildGoogleConfig({ email: 'x@gmail.com', refreshToken: 'r', services: ['calendar'] }, SECRET);
  const [dest] = await db.insert(schema.destinations).values({ teamId: teamA, kind: 'google', label: 'Agenda', config }).returning();
  const gmail = fakeGmail(MESSAGES);
  const stats = await syncMailbox(db, teamA, dest!.id, deps(gmail));
  assert.equal(stats.status, 'non_connecte');
  assert.equal(gmail.counts.get, 0);
});
