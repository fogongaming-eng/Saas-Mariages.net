/**
 * Sauvegardes du moteur PostgreSQL : rétention, clé, puis sur un vrai serveur (sauté en root : PostgreSQL refuse
 * de tourner en administrateur) un aller-retour chiffré restauré à l'identique, et les refus (mauvaise clé, fichier
 * altéré) qui ne laissent rien dans la base cible.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import {
  BackupError, keyId, newBackupKey, parseKey, restoreBackup, retention, writeBackup,
} from '../lib/db/sauvegarde';
import { backupDue, backupFileName, backupPaths, listBackups, readJournal, runBackup, runRestore } from '../lib/db/sauvegarde-locale';
import { engineUrl, findNative, readAccess, startEngine } from '../scripts/moteur-postgres.mjs';

const day = (iso: string) => new Date(`${iso}T03:00:00.000Z`);

test('rétention : une sauvegarde par jour sur 7 jours, une par semaine sur 4 semaines, la plus récente toujours', () => {
  const files = [
    '2026-10-26', '2026-10-26b', '2026-10-25', '2026-10-24', '2026-10-23', '2026-10-22', '2026-10-21', '2026-10-20',
    '2026-10-19', '2026-10-14', '2026-10-12', '2026-10-05', '2026-09-28', '2026-09-20', '2026-08-01',
  ].map((name) => ({ name, createdAt: day(name.slice(0, 10)) }));
  const { keep, remove } = retention(files, day('2026-10-26'));
  assert.ok(keep.includes('2026-10-26b') || keep.includes('2026-10-26'), 'la plus récente est gardée');
  for (const name of ['2026-10-25', '2026-10-24', '2026-10-23', '2026-10-22', '2026-10-21', '2026-10-20']) assert.ok(keep.includes(name), name);
  assert.ok(keep.includes('2026-10-14') || keep.includes('2026-10-12'), 'une sauvegarde de la semaine précédente');
  assert.ok(keep.includes('2026-10-05'), 'une sauvegarde il y a trois semaines');
  assert.ok(remove.includes('2026-08-01'), 'les sauvegardes trop anciennes partent');
  assert.equal(keep.filter((name) => name.startsWith('2026-10-26')).length, 1, 'une seule par jour');
  assert.equal(new Set([...keep, ...remove]).size, files.length);
});

test('clé : 32 octets, identifiant stable, clé illisible refusée', () => {
  const key = newBackupKey();
  assert.equal(key.length, 32);
  assert.equal(keyId(key), keyId(Buffer.from(key)));
  assert.notEqual(keyId(key), keyId(newBackupKey()));
  assert.deepEqual(parseKey(`${key.toString('base64')}\n`), key);
  assert.throws(() => parseKey('trop-courte'), BackupError);
});

test('sauvegarde due : aucune sauvegarde vérifiée, ou la dernière a plus de 20 heures', () => {
  const now = new Date('2026-10-26T12:00:00.000Z');
  const entry = (createdAt: string, verified = true, error?: string) => ({ file: 'f', createdAt, bytes: 1, tables: 1, rows: 1, verified, copied: false, error });
  assert.equal(backupDue([], now), true);
  assert.equal(backupDue([entry('2026-10-26T02:00:00.000Z')], now), false);
  assert.equal(backupDue([entry('2026-10-25T14:00:00.000Z')], now), true);
  assert.equal(backupDue([entry('2026-10-26T02:00:00.000Z', false)], now), true, 'une sauvegarde non vérifiée ne compte pas');
  assert.equal(backupDue([entry('2026-10-26T02:00:00.000Z', true, 'échec')], now), true);
});

test('fichiers : nom horodaté relu tel quel, dossiers hors du code, copie hors machine facultative', () => {
  const now = new Date('2026-10-26T05:12:09.000Z');
  assert.equal(backupFileName(now), 'aumatly-2026-10-26T05-12-09Z.sauvegarde');
  const paths = backupPaths({}, '/Users/axel');
  assert.deepEqual(paths, { dir: '/Users/axel/.aumatly/sauvegardes', keyFile: '/Users/axel/.aumatly/sauvegarde.cle', copyDir: null });
  assert.equal(backupPaths({ AUMATLY_SAUVEGARDE_COPIE: '/Volumes/Disque/Aumatly' }, '/h').copyDir, '/Volumes/Disque/Aumatly');
  const dir = mkdtempSync(join(tmpdir(), 'sauvegarde-noms-'));
  writeFileSync(join(dir, backupFileName(now)), '');
  writeFileSync(join(dir, 'notes.txt'), '');
  assert.deepEqual(listBackups(dir), [{ name: 'aumatly-2026-10-26T05-12-09Z.sauvegarde', createdAt: now }]);
  rmSync(dir, { recursive: true, force: true });
});

const root = typeof process.getuid === 'function' && process.getuid() === 0;
const skip = root || !findNative() ? 'root ou binaires absents' : false;

async function engine() {
  const dir = mkdtempSync(join(tmpdir(), 'sauvegarde-moteur-'));
  const started = await startEngine({ env: { AUMATLY_POSTGRES_DIR: dir } });
  const access = readAccess(dir)!;
  const admin = postgres(engineUrl(access, { database: 'postgres', role: access.admin }), { max: 1, onnotice: () => {} });
  const freshDatabase = async (name: string) => {
    await admin.unsafe(`create database "${name}" owner "${access.app.user}"`);
    return postgres(engineUrl(access, { database: name }), { max: 2, prepare: false, onnotice: () => {} });
  };
  const close = async () => { await admin.end(); started.stop(); rmSync(dir, { recursive: true, force: true }); };
  return { url: started.url, freshDatabase, close };
}

async function sampleData(sql: postgres.Sql) {
  await migrate(drizzle(sql), { migrationsFolder: './lib/db/migrations' });
  // Texte converti par PostgreSQL : drizzle() a remplacé les convertisseurs JSON de ce client (comme dans l'application).
  await sql`insert into teams (name, follow_up_days) values ('Studio Zoé Ålm', ${JSON.stringify([3, 7])}::jsonb)`;
  await sql`insert into users (name, email, password_hash) values ('Zoé', 'zoe@exemple.fr', 'empreinte')`;
  await sql`insert into leads (team_id, couple_name, message, source, wedding_date, guests)
    values (1, 'Léa & Tom', ${'Ligne 1\nLigne\t2 \\ fin « guillemets »'}, 'email', '2027-06-14', 120),
           (1, 'Inès', null, 'mariages_net', null, null)`;
  await sql`insert into notifications (team_id, type, title, body) values (1, 'demande', 'Nouvelle demande', 'Léa & Tom')`;
}

test('vrai serveur : sauvegarde chiffrée, restaurée à l’identique dans une base neuve', { skip, timeout: 180_000 }, async () => {
  const pg = await engine();
  const work = mkdtempSync(join(tmpdir(), 'sauvegarde-fichiers-'));
  const source = postgres(pg.url, { max: 2, prepare: false, onnotice: () => {} });
  try {
    await sampleData(source);
    const key = newBackupKey();
    const file = join(work, 'aumatly.sauvegarde');
    const manifest = await writeBackup(source, key, file);
    assert.equal(statSync(file).mode & 0o777, 0o600, 'fichier lisible par son propriétaire seulement');
    const raw = readFileSync(file);
    assert.ok(!raw.includes(Buffer.from('Léa & Tom')) && !raw.includes(Buffer.from('zoe@exemple.fr')), 'rien n’est lisible en clair');
    assert.equal(manifest.tables.find((t) => t.name === 'leads')!.rows, 2);
    assert.ok(manifest.migrations.length >= 20);

    const target = await pg.freshDatabase('restauration');
    const result = await restoreBackup(target, file, key, { migrationsFolder: './lib/db/migrations' });
    assert.equal(result.identical, true, 'chaque table relue à l’octet près');
    const [lead] = await target`select couple_name, message, wedding_date::text as day from leads where guests = 120`;
    assert.deepEqual(lead, { couple_name: 'Léa & Tom', message: 'Ligne 1\nLigne\t2 \\ fin « guillemets »', day: '2027-06-14' });
    const [team] = await target`select follow_up_days from teams`;
    assert.deepEqual(team!.follow_up_days, [3, 7]);
    const [{ id }] = await target`insert into leads (team_id, couple_name, message, source) values (1, 'Nouveau', 'Bonjour', 'email') returning id`;
    assert.equal(id, 3, 'les compteurs repartent après les identifiants restaurés');
    await target.end();
  } finally {
    await source.end();
    await pg.close();
    rmSync(work, { recursive: true, force: true });
  }
});

test('vrai serveur : mauvaise clé ou fichier altéré refusés, la base cible reste vide', { skip, timeout: 180_000 }, async () => {
  const pg = await engine();
  const work = mkdtempSync(join(tmpdir(), 'sauvegarde-fichiers-'));
  const source = postgres(pg.url, { max: 2, prepare: false, onnotice: () => {} });
  try {
    await sampleData(source);
    const key = newBackupKey();
    const file = join(work, 'aumatly.sauvegarde');
    await writeBackup(source, key, file);

    const wrongKey = await pg.freshDatabase('mauvaise_cle');
    await assert.rejects(restoreBackup(wrongKey, file, newBackupKey(), { migrationsFolder: './lib/db/migrations' }), /autre clé/);
    const [{ n }] = await wrongKey`select count(*)::int as n from information_schema.tables where table_schema = 'public'`;
    assert.equal(n, 0, 'rien n’est créé avec une mauvaise clé');
    await wrongKey.end();

    const tampered = join(work, 'alteree.sauvegarde');
    const bytes = readFileSync(file);
    bytes[bytes.length - 40] ^= 0xff; // un octet changé dans les données chiffrées
    writeFileSync(tampered, bytes);
    const altered = await pg.freshDatabase('alteree');
    await assert.rejects(restoreBackup(altered, tampered, key, { migrationsFolder: './lib/db/migrations' }), BackupError);
    const [{ leads }] = await altered`select count(*)::int as leads from information_schema.tables where table_schema = 'public' and table_name = 'leads'`;
    if (leads) {
      const [{ rows }] = await altered`select count(*)::int as rows from leads`;
      assert.equal(rows, 0, 'aucune donnée d’un fichier altéré n’est gardée');
    }
    await altered.end();

    // Base d'origine incohérente (une demande sans son équipe) : la base cible refuse la ligne, l'erreur est dite
    // (au lieu d'attendre indéfiniment) et rien n'est gardé.
    await source.unsafe('alter table leads drop constraint leads_team_id_teams_id_fk');
    await source`insert into leads (team_id, couple_name, message, source) values (999, 'Orpheline', 'Bonjour', 'email')`;
    const orphan = join(work, 'orpheline.sauvegarde');
    await writeBackup(source, key, orphan);
    const refusing = await pg.freshDatabase('refus');
    await assert.rejects(restoreBackup(refusing, orphan, key, { migrationsFolder: './lib/db/migrations' }), /leads.*foreign key|leads.*clé étrangère/i);
    const [{ rows }] = await refusing`select count(*)::int as rows from leads`;
    assert.equal(rows, 0);
    await refusing.end();
  } finally {
    await source.end();
    await pg.close();
    rmSync(work, { recursive: true, force: true });
  }
});

test('vrai serveur : sauvegarde du jour vérifiée par une restauration de contrôle, puis remise en place', { skip, timeout: 240_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sauvegarde-locale-'));
  const home = join(dir, 'maison');
  const env = { AUMATLY_POSTGRES_DIR: join(dir, 'moteur'), AUMATLY_SAUVEGARDE_COPIE: join(dir, 'copie') };
  const started = await startEngine({ env });
  try {
    let app = postgres(started.url, { max: 2, prepare: false, onnotice: () => {} });
    await sampleData(app);
    await app.end();
    const lines: string[] = [];
    const entry = await runBackup({ url: started.url, env, home, log: (line) => lines.push(line) });
    assert.equal(entry.error, undefined);
    assert.equal(entry.verified, true, 'restaurée dans une base jetable et relue à l’identique');
    assert.equal(entry.copied, true);
    assert.ok(lines.some((line) => line.includes('Clé de sauvegarde créée')));
    assert.ok(!lines.join('\n').includes(readFileSync(join(home, '.aumatly', 'sauvegarde.cle'), 'utf8').trim()), 'la clé n’est jamais écrite dans le journal');
    assert.equal(statSync(join(home, '.aumatly', 'sauvegarde.cle')).mode & 0o777, 0o600);
    assert.equal(readJournal(join(home, '.aumatly', 'sauvegardes')).length, 1);
    assert.equal(backupDue(readJournal(join(home, '.aumatly', 'sauvegardes'))), false);
    const admin = postgres(engineUrl(readAccess(env.AUMATLY_POSTGRES_DIR)!, { database: 'postgres', role: readAccess(env.AUMATLY_POSTGRES_DIR)!.admin }), { max: 1, onnotice: () => {} });
    const [{ scratch }] = await admin`select count(*)::int as scratch from pg_database where datname = 'aumatly_verification'`;
    assert.equal(scratch, 0, 'la base de contrôle est supprimée');

    // Une erreur après la sauvegarde (demande effacée), puis restauration : la base revient à l'état sauvegardé.
    app = postgres(started.url, { max: 1, prepare: false, onnotice: () => {} });
    await app`delete from leads where couple_name = 'Léa & Tom'`;
    await assert.rejects(runRestore({ url: started.url, env, home, file: join(home, '.aumatly', 'sauvegardes', entry.file) }), /connexions à la base/);
    await app.end();
    const restored = await runRestore({ url: started.url, env, home, file: join(home, '.aumatly', 'sauvegardes', entry.file) });
    assert.match(restored.previous, /^aumatly_avant_\d{8}_\d{6}$/);
    app = postgres(started.url, { max: 1, prepare: false, onnotice: () => {} });
    const [{ couples }] = await app`select count(*)::int as couples from leads where couple_name = 'Léa & Tom'`;
    assert.equal(couples, 1);
    await app.end();
    const [{ kept }] = await admin`select count(*)::int as kept from pg_database where datname = ${restored.previous}`;
    assert.equal(kept, 1, 'l’ancienne base est gardée');
    await admin.end();
  } finally {
    started.stop();
    rmSync(dir, { recursive: true, force: true });
  }
});
