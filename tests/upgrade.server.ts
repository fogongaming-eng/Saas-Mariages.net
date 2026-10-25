/**
 * Mise à niveau d'une base déjà en service (état 0013, celui de la base de production au 25 oct. 2026)
 * vers la version actuelle : les comptes existants se connectent par mot de passe et par Google, sans doublon,
 * et les e-mails déjà triés ne sont ni relus ni retriés.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { and, eq } from 'drizzle-orm';
import * as schema from '@/lib/db/schema';
import { hashPassword } from '@/lib/auth/session';
import { buildGoogleConfig } from '@/lib/google/destination';
import { syncMailbox, type SyncDeps } from '@/lib/mailbox/sync';

const SECRET = 'secret-de-test-assez-long-pour-hkdf';
const b64 = (text: string) => Buffer.from(text).toString('base64url');

/** Copie des migrations arrêtée à `tag` : reproduit une base restée sur une ancienne version. */
function migrationsUpTo(tag: string) {
  const dir = mkdtempSync(join(tmpdir(), 'aumatly-migrations-'));
  cpSync('./lib/db/migrations', dir, { recursive: true });
  const journalPath = join(dir, 'meta', '_journal.json');
  const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: { tag: string }[] };
  const last = journal.entries.findIndex((entry) => entry.tag === tag);
  assert.ok(last >= 0, `migration ${tag} introuvable`);
  journal.entries = journal.entries.slice(0, last + 1);
  writeFileSync(journalPath, JSON.stringify(journal));
  return dir;
}

/** Gmail minimal : `history` oublié (404), la liste récente renvoie les messages donnés. */
function gmailWithExpiredHistory(ids: string[]) {
  const read: string[] = [];
  const fn = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    if (url.hostname === 'oauth2.googleapis.com') return reply({ access_token: 'acces' });
    const path = url.pathname.replace('/gmail/v1/users/me', '');
    if (path === '/profile') return reply({ emailAddress: 'pro@gmail.com', historyId: '300' });
    if (path === '/history') return reply({}, 404);
    if (path === '/labels' && init?.method === 'POST') return reply({ id: `L-${JSON.parse(String(init.body)).name}`, name: JSON.parse(String(init.body)).name });
    if (path === '/labels') return reply({ labels: [] });
    if (path === '/messages' && (init?.method ?? 'GET') === 'GET') return reply({ messages: ids.map((id) => ({ id })) });
    if (/^\/messages\/[^/]+\/modify$/.test(path)) return reply({});
    const get = path.match(/^\/messages\/([^/]+)$/);
    if (get) {
      read.push(get[1]!);
      const headers = [{ name: 'From', value: 'Banque <contact@banque.fr>' }, { name: 'Subject', value: 'Facture' }, { name: 'Message-ID', value: `<${get[1]}@test>` }];
      return reply({ id: get[1], threadId: `t-${get[1]}`, internalDate: String(Date.now()), payload: { mimeType: 'text/plain', headers, body: { data: b64('Montant dû') } } });
    }
    return reply({ error: 'inconnu' }, 404);
  }) as typeof fetch;
  return Object.assign(fn, { read });
}

test('base en service (état 0013) mise à niveau : connexions et boîtes Gmail continuent de marcher', async (t) => {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  const oldMigrations = migrationsUpTo('0013_cuddly_zuras');
  t.after(async () => { await client.close(); rmSync(oldMigrations, { recursive: true, force: true }); });

  // 1. Base telle qu'elle est en production avant la mise à jour.
  await migrate(database, { migrationsFolder: oldMigrations });
  const passwordHash = await hashPassword('mot-de-passe-historique');
  const google = buildGoogleConfig({ email: 'pro.google@gmail.com', refreshToken: 'jeton-durable', services: ['gmail', 'calendar'] }, SECRET);
  await client.exec(`
    insert into users (id, email, password_hash, role, name) values (1, 'pro.mdp@exemple.fr', '${passwordHash}', 'owner', 'Pro MDP');
    insert into users (id, email, password_hash, role, google_subject) values (2, 'pro.google@gmail.com', '${passwordHash}', 'owner', 'sub-google-2');
    insert into users (id, email, password_hash, role, google_subject) values (3, 'deux.boites@gmail.com', '${passwordHash}', 'owner', 'sub-google-3');
    select setval('users_id_seq', 3);
    insert into teams (id, name) values (1, 'Studio MDP'), (2, 'Studio Google'), (3, 'Studio deux boîtes');
    select setval('teams_id_seq', 3);
    insert into team_members (user_id, team_id, role) values (1, 1, 'owner'), (2, 2, 'owner'), (3, 3, 'owner');
    insert into destinations (id, team_id, kind, label, config) values
      (10, 2, 'google', 'Google — pro.google@gmail.com', '${JSON.stringify(google)}'::jsonb),
      (20, 3, 'google', 'Google — boîte 1', '${JSON.stringify(google)}'::jsonb),
      (21, 3, 'google', 'Google — boîte 2', '${JSON.stringify(google)}'::jsonb);
    select setval('destinations_id_seq', 21);
    insert into mailbox_syncs (team_id, destination_id, email, history_id, status) values
      (2, 10, 'pro.google@gmail.com', '100', 'operationnelle'),
      (3, 20, 'boite1@gmail.com', '100', 'operationnelle'),
      (3, 21, 'boite2@gmail.com', '100', 'operationnelle');
    insert into mail_items (team_id, gmail_id, category, decided_by, labeled) values
      (2, 'm1', 'administratif', 'regle', true),
      (2, 'm2', 'administratif', 'regle', true),
      (3, 'x1', 'administratif', 'regle', true);
  `);
  // Comme sur Supabase : les rôles de l'API publique (anon, authenticated) reçoivent par défaut tous les droits
  // sur chaque nouvelle table ; les tables existantes de la production leur ont été retirées.
  await client.exec(`
    create role anon nologin;
    create role authenticated nologin;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on sequences to anon, authenticated;
  `);

  // 2. Mise à jour : toutes les migrations du dépôt.
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  (globalThis as typeof globalThis & { __db?: unknown }).__db = database;

  await t.test('les nouvelles tables (mots de passe, sessions, tâches) restent fermées à l’API publique', async () => {
    const exposed = await client.query<{ grantee: string; table_name: string }>(`
      select grantee, table_name from information_schema.role_table_grants
      where table_schema = 'public' and grantee in ('anon', 'authenticated')
      order by table_name`);
    assert.deepEqual(exposed.rows, [], 'aucun droit pour anon / authenticated');
    const sequences = await client.query<{ seq: string }>(`
      select c.relname as seq from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'S'
        and (has_sequence_privilege('anon', c.oid, 'USAGE') or has_sequence_privilege('authenticated', c.oid, 'USAGE'))`);
    assert.deepEqual(sequences.rows, [], 'aucune séquence utilisable par l’API publique');
  });

  await t.test('chaque compte historique a son identifiant de connexion, sans doublon', async () => {
    const accounts = await database.select().from(schema.authAccounts);
    const credential = accounts.filter((account) => account.providerId === 'credential').map((account) => account.userId).sort();
    assert.deepEqual(credential, [1, 2, 3]);
    const googleAccounts = accounts.filter((account) => account.providerId === 'google');
    assert.deepEqual(googleAccounts.map((account) => [account.userId, account.accountId]).sort(), [[2, 'sub-google-2'], [3, 'sub-google-3']]);
    const people = await database.select().from(schema.users);
    assert.ok(people.every((person) => person.name.length > 0), 'nom rempli pour tous');
  });

  await t.test('les e-mails déjà triés sont rattachés à leur boîte (équipe à une seule boîte)', async () => {
    const items = await database.select().from(schema.mailItems).where(eq(schema.mailItems.teamId, 2));
    assert.deepEqual(items.map((item) => item.destinationId), [10, 10]);
    const ambiguous = await database.select().from(schema.mailItems).where(eq(schema.mailItems.teamId, 3));
    assert.deepEqual(ambiguous.map((item) => item.destinationId), [null], 'deux boîtes : aucun rattachement deviné');
  });

  await t.test('synchronisation après mise à jour : les messages déjà triés ne sont ni relus ni dupliqués', async () => {
    const gmail = gmailWithExpiredHistory(['m3', 'm2', 'm1']);
    const deps: SyncDeps = {
      fetch: gmail, secret: SECRET, credentials: { clientId: 'id', clientSecret: 's' }, classify: () => null,
      handlers: { ingest: async () => ({ leadId: null }) },
    };
    const stats = await syncMailbox(database, 2, 10, deps);
    assert.equal(stats.status, 'operationnelle');
    assert.deepEqual(gmail.read, ['m3'], 'seul le nouveau message est lu');
    const items = await database.select().from(schema.mailItems).where(eq(schema.mailItems.teamId, 2));
    assert.equal(items.length, 3);
  });

  await t.test('connexion par mot de passe (Better Auth) d’un compte historique', async () => {
    const { betterAuthInstance } = await import('@/lib/auth/better-auth');
    const result = await betterAuthInstance.api.signInEmail({ body: { email: 'pro.mdp@exemple.fr', password: 'mot-de-passe-historique' } });
    assert.equal(Number(result.user.id), 1);
    const sessions = await database.select().from(schema.authSessions).where(eq(schema.authSessions.userId, 1));
    assert.equal(sessions.length, 1);
    await assert.rejects(
      betterAuthInstance.api.signInEmail({ body: { email: 'pro.mdp@exemple.fr', password: 'mauvais-mot-de-passe' } }),
      'un mauvais mot de passe reste refusé',
    );
  });

  await t.test('connexion Google d’un compte historique : même compte, même équipe, aucun doublon', async () => {
    const { authenticateGoogleIdentity } = await import('@/lib/google/sign-in-account');
    const account = await authenticateGoogleIdentity({ subject: 'sub-google-2', email: 'pro.google@gmail.com', emailVerified: true });
    assert.equal(account.user.id, 2);
    assert.equal(account.team.id, 2);
    assert.equal(account.created, false);
    const googleAccounts = await database.select().from(schema.authAccounts)
      .where(and(eq(schema.authAccounts.userId, 2), eq(schema.authAccounts.providerId, 'google')));
    assert.equal(googleAccounts.length, 1);
    assert.equal((await database.select().from(schema.users)).length, 3, 'aucun compte créé en double');
  });
});
