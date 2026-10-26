/**
 * Moteur PostgreSQL d'Aumatly : liens des bibliothèques recréés (npm peut bloquer le script du paquet), accès
 * privé, adresse locale, port libre ; puis un vrai serveur créé, arrêté et relancé sur la même base
 * (sauté en administrateur : PostgreSQL refuse de tourner en root).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readlinkSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import postgres from 'postgres';
import { count, gte, sql as sql_ } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { postgresDatabase } from '../lib/db/drizzle';
import { mailItems } from '../lib/db/schema';
import { importReprise } from '../lib/db/reprise';
import { FILE } from './fixtures/reprise';
import {
  engineDir, engineUrl, findNative, freePort, hydrateSymlinks, isLocalDatabaseUrl, platformPackage, readAccess, startEngine, writeAccess,
} from '../scripts/moteur-postgres.mjs';

test('liens des bibliothèques recréés une seule fois, sans sortir du paquet', () => {
  const root = mkdtempSync(join(tmpdir(), 'moteur-paquet-'));
  const native = join(root, 'native');
  mkdirSync(join(native, 'lib'), { recursive: true });
  mkdirSync(join(native, 'bin'), { recursive: true });
  writeFileSync(join(native, 'lib', 'libz.1.3.2.dylib'), 'bibliothèque');
  writeFileSync(join(native, 'pg-symlinks.json'), JSON.stringify([
    { source: 'native/lib/libz.1.3.2.dylib', target: 'native/lib/libz.1.dylib' },
    { source: 'native/lib/libz.1.3.2.dylib', target: '../../etc/ailleurs' },
    { source: 'native/lib/absente.dylib', target: 'native/lib/absente.1.dylib' },
  ]));
  assert.equal(hydrateSymlinks(native), 1);
  const link = join(native, 'lib', 'libz.1.dylib');
  assert.ok(lstatSync(link).isSymbolicLink());
  assert.equal(readlinkSync(link), 'libz.1.3.2.dylib'); // relatif : le paquet peut être déplacé
  assert.equal(hydrateSymlinks(native), 0);
  assert.equal(existsSync(join(root, '..', '..', 'etc', 'ailleurs')), false);
});

test('accès au moteur : fichier privé, adresse locale avec mot de passe encodé', () => {
  const dir = mkdtempSync(join(tmpdir(), 'moteur-acces-'));
  assert.equal(readAccess(dir), null);
  const access = { port: 5433, database: 'aumatly', admin: { user: 'aumatly_admin', password: 'admin-secret' }, app: { user: 'aumatly', password: 'a/b+c=' } };
  writeAccess(dir, access);
  assert.deepEqual(readAccess(dir), access);
  writeFileSync(join(dir, 'acces.json'), JSON.stringify({ user: 'ancien', password: 'x', database: 'aumatly', port: 5433 }));
  assert.equal(readAccess(dir), null); // format incomplet : refusé plutôt que deviné
  writeAccess(dir, access);
  if (process.platform !== 'win32') assert.equal(statSync(join(dir, 'acces.json')).mode & 0o777, 0o600);
  const url = engineUrl(access);
  assert.equal(url, 'postgresql://aumatly:a%2Fb%2Bc%3D@127.0.0.1:5433/aumatly');
  assert.equal(isLocalDatabaseUrl(url), true);
  assert.equal(isLocalDatabaseUrl('postgresql://u:p@aws-0-eu-west-3.pooler.supabase.com:6543/postgres'), false);
  assert.equal(isLocalDatabaseUrl('pas une adresse'), false);
});

test('dossier du moteur hors du code, port libre trouvé, paquet de la plateforme', async () => {
  assert.equal(engineDir({}, '/Users/axel'), join('/Users/axel', '.aumatly', 'postgres'));
  assert.equal(engineDir({ AUMATLY_POSTGRES_DIR: '/srv/aumatly/pg' }, '/Users/axel'), '/srv/aumatly/pg');
  assert.equal(platformPackage('darwin', 'arm64'), '@embedded-postgres/darwin-arm64');
  const busy = createServer().listen(0, '127.0.0.1');
  await new Promise((done) => busy.once('listening', done));
  const port = (busy.address() as { port: number }).port;
  try {
    const found = await freePort(port);
    assert.ok(found > port);
  } finally {
    busy.close();
  }
});

const root = typeof process.getuid === 'function' && process.getuid() === 0;
test('vrai serveur : créé, joignable, arrêté puis relancé sur les mêmes données', { skip: root || !findNative() ? 'root ou binaires absents' : false, timeout: 180_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'moteur-reel-'));
  const env = { AUMATLY_POSTGRES_DIR: dir };
  const first = await startEngine({ env });
  try {
    assert.equal(first.created, true);
    const sql = postgres(first.url, { max: 1 });
    await sql`create table essai (id serial primary key, mot text)`;
    await sql`insert into essai (mot) values ('conservé')`;
    const [{ zone, superuser }] = await sql<{ zone: string; superuser: boolean }[]>`
      select current_setting('TimeZone') as zone, (select rolsuper from pg_roles where rolname = current_user) as superuser`;
    assert.equal(zone, 'UTC');
    assert.equal(superuser, false); // l'application n'a pas les droits d'administration du moteur
    await sql.end();
  } finally {
    first.stop();
  }
  const second = await startEngine({ env });
  try {
    assert.equal(second.created, false);
    assert.equal(second.reused, false);
    const sql = postgres(second.url, { max: 1, prepare: false, onnotice: () => {} });
    const [{ mot }] = await sql<{ mot: string }[]>`select mot from essai`;
    assert.equal(mot, 'conservé');
    // Schéma d'Aumatly puis reprise par postgres.js, comme « npm run demarrer » sur le Mac.
    await migrate(drizzle(sql), { migrationsFolder: './lib/db/migrations' });
    const result = await sql.begin((tx) => importReprise(
      async (query, params) => [...await tx.unsafe(query, (params ?? []) as never[])] as Record<string, unknown>[],
      FILE,
    ));
    assert.equal(result.status, 'importe');
    const [{ leads, accounts }] = await sql<{ leads: number; accounts: number }[]>`
      select (select count(*)::int from leads) as leads, (select count(*)::int from auth_accounts) as accounts`;
    assert.deepEqual({ leads, accounts }, { leads: 1, accounts: 3 });
    await sql.end();
    // Base telle que l'application l'ouvre : une date JavaScript dans une expression SQL libre (page « E-mails triés »)
    // passe par postgres.js sans erreur, et désigne le même instant.
    const app = postgresDatabase(second.url);
    const since = new Date('2026-10-13T00:00:00.000Z');
    const [{ value }] = await app.select({ value: count() }).from(mailItems)
      .where(gte(sql_`coalesce(${mailItems.receivedAt}, ${mailItems.createdAt})`, since));
    assert.equal(value, 0);
    const [{ day }] = await app.execute<{ day: string }>(sql_`select to_char(${since} at time zone 'UTC', 'YYYY-MM-DD HH24:MI') as day`);
    assert.equal(day, '2026-10-13 00:00');
    await app.$client.end();
    // Déjà lancé : réutilisé tel quel, sans redémarrage.
    const third = await startEngine({ env });
    assert.equal(third.reused, true);
  } finally {
    second.stop();
    rmSync(dir, { recursive: true, force: true });
  }
});
