/**
 * Sauvegardes sur l'ordinateur (ou la VM) qui fait tourner le moteur PostgreSQL d'Aumatly :
 * - fichiers dans ~/.aumatly/sauvegardes (hors du dossier du code), clé dans ~/.aumatly/sauvegarde.cle (droits 600) ;
 * - chaque sauvegarde est aussitôt restaurée dans une base jetable et relue avant d'être déclarée bonne ;
 * - rétention 7 jours + 4 semaines, copie facultative dans un dossier hors machine (iCloud Drive, disque externe…) ;
 * - journal lu par le bilan des connexions.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import postgres from 'postgres';
import { engineDir, engineUrl, portInUse, readAccess } from '@/scripts/moteur-postgres.mjs';
import { BackupError, newBackupKey, parseKey, restoreBackup, retention, writeBackup } from './sauvegarde';
import { backupPaths, journalFile, readJournal, type JournalEntry } from './sauvegarde-journal';

export { backupDue, backupPaths, lastVerified, readJournal, type JournalEntry } from './sauvegarde-journal';

type Env = Record<string, string | undefined>;

/** Clé de chiffrement : créée une fois (droits 600), jamais écrite dans un journal. */
export function loadOrCreateKey(file: string, env: Env = process.env): { key: Buffer; created: boolean } {
  if (env.AUMATLY_SAUVEGARDE_CLE) return { key: parseKey(env.AUMATLY_SAUVEGARDE_CLE), created: false };
  if (existsSync(file)) return { key: parseKey(readFileSync(file, 'utf8')), created: false };
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const key = newBackupKey();
  writeFileSync(file, `${key.toString('base64')}\n`, { mode: 0o600, flag: 'wx' });
  return { key, created: true };
}

export function loadKey(file: string, env: Env = process.env): Buffer {
  if (env.AUMATLY_SAUVEGARDE_CLE) return parseKey(env.AUMATLY_SAUVEGARDE_CLE);
  if (!existsSync(file)) throw new BackupError(`Clé de sauvegarde introuvable : copiez votre clé dans ${file} (ou dans AUMATLY_SAUVEGARDE_CLE).`);
  return parseKey(readFileSync(file, 'utf8'));
}

function appendJournal(dir: string, entry: JournalEntry) {
  writeFileSync(journalFile(dir), `${JSON.stringify([...readJournal(dir), entry].slice(-60), null, 1)}\n`, { mode: 0o600 });
}

// ── Fichiers ──────────────────────────────────────────────────────────────────────────────────

const FILE_PATTERN = /^aumatly-(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})Z\.sauvegarde$/;

export const backupFileName = (now: Date) => `aumatly-${now.toISOString().slice(0, 19).replace(/:/g, '-')}Z.sauvegarde`;

export function listBackups(dir: string): { name: string; createdAt: Date }[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const match = name.match(FILE_PATTERN);
    return match ? [{ name, createdAt: new Date(`${match[1]}T${match[2]}:${match[3]}:${match[4]}Z`) }] : [];
  });
}

function applyRetention(dir: string, now: Date): string[] {
  const { remove } = retention(listBackups(dir), now);
  for (const name of remove) rmSync(join(dir, name), { force: true });
  return remove;
}

// ── Moteur local ──────────────────────────────────────────────────────────────────────────────

/** Accès administrateur du moteur local, si l'adresse de l'application pointe bien vers lui. */
function localEngine(url: string, env: Env, home: string) {
  const access = readAccess(engineDir(env, home));
  if (!access) return null;
  try {
    const parsed = new URL(url);
    if (!['127.0.0.1', 'localhost'].includes(parsed.hostname) || Number(parsed.port) !== access.port) return null;
  } catch {
    return null;
  }
  return access;
}

const quiet = { onnotice: () => {} };
const quoteIdent = (name: string) => `"${name.replace(/"/g, '""')}"`;

// ── Sauvegarde ────────────────────────────────────────────────────────────────────────────────

export type RunOptions = {
  /** Adresse de la base de l'application (POSTGRES_URL). */
  url: string;
  env?: Env;
  home?: string;
  now?: Date;
  migrationsFolder?: string;
  log?: (line: string) => void;
};

/**
 * Sauvegarde maintenant : fichier chiffré, restauration de contrôle dans une base jetable, rétention, copie hors
 * machine, journal. Renvoie l'entrée du journal (avec `error` en cas d'échec, sans lever).
 */
export async function runBackup(options: RunOptions): Promise<JournalEntry> {
  const env = options.env ?? process.env;
  const home = options.home ?? homedir();
  const now = options.now ?? new Date();
  const log = options.log ?? (() => {});
  const migrationsFolder = options.migrationsFolder ?? join(process.cwd(), 'lib', 'db', 'migrations');
  const paths = backupPaths(env, home);
  mkdirSync(paths.dir, { recursive: true, mode: 0o700 });
  const name = backupFileName(now);
  const file = join(paths.dir, name);
  const entry: JournalEntry = { file: name, createdAt: now.toISOString(), bytes: 0, tables: 0, rows: 0, verified: false, copied: false };

  const { key, created } = loadOrCreateKey(paths.keyFile, env);
  if (created) log(`Clé de sauvegarde créée (${paths.keyFile}). Gardez-en une copie hors de cet ordinateur : « npm run sauvegarde -- --montrer-la-cle ».`);

  const app = postgres(options.url, { max: 2, prepare: false, ...quiet });
  try {
    const manifest = await writeBackup(app, key, file, now);
    entry.bytes = statSync(file).size;
    entry.tables = manifest.tables.length;
    entry.rows = manifest.tables.reduce((total, table) => total + table.rows, 0);

    // Restauration de contrôle : une sauvegarde n'est bonne que si elle se remet en place à l'identique.
    const access = localEngine(options.url, env, home);
    if (access) {
      const admin = postgres(engineUrl(access, { database: 'postgres', role: access.admin }), { max: 1, ...quiet });
      const scratch = 'aumatly_verification';
      try {
        await admin.unsafe(`drop database if exists ${quoteIdent(scratch)} with (force)`);
        await admin.unsafe(`create database ${quoteIdent(scratch)} owner ${quoteIdent(access.app.user)}`);
        const target = postgres(engineUrl(access, { database: scratch }), { max: 2, prepare: false, ...quiet });
        try {
          const result = await restoreBackup(target, file, key, { migrationsFolder });
          entry.verified = result.identical;
          if (!result.identical) entry.error = 'restauration de contrôle incomplète';
        } finally {
          await target.end();
        }
      } finally {
        await admin.unsafe(`drop database if exists ${quoteIdent(scratch)} with (force)`).catch(() => undefined);
        await admin.end();
      }
    } else {
      log('Base externe : restauration de contrôle impossible ici (vérifiez-la sur le serveur de la base).');
    }

    const removed = applyRetention(paths.dir, now);
    if (paths.copyDir) {
      try {
        mkdirSync(paths.copyDir, { recursive: true });
        copyFileSync(file, join(paths.copyDir, name));
        applyRetention(paths.copyDir, now);
        entry.copied = true;
      } catch (error) {
        log(`Copie hors machine impossible (${paths.copyDir}) : ${error instanceof Error ? error.message : error}`);
      }
    }
    log(`Sauvegarde ${entry.verified ? 'vérifiée' : 'faite'} : ${entry.tables} tables, ${entry.rows} lignes, ${Math.ceil(entry.bytes / 1024)} Ko${entry.copied ? ', copiée hors machine' : ''}${removed.length ? ` (${removed.length} ancienne(s) retirée(s))` : ''}.`);
  } catch (error) {
    entry.error = (error instanceof Error ? error.message : String(error)).slice(0, 300);
    rmSync(file, { force: true });
    log(`Sauvegarde en échec : ${entry.error}`);
  } finally {
    await app.end();
    appendJournal(paths.dir, entry);
  }
  return entry;
}

// ── Restauration ──────────────────────────────────────────────────────────────────────────────

/**
 * Remet une sauvegarde à la place de la base de l'application (Aumatly arrêté). La base actuelle est gardée sous un
 * autre nom ; rien n'est échangé si la restauration ou sa vérification échoue.
 */
export async function runRestore(options: RunOptions & { file: string; appPort?: number }): Promise<{ previous: string; rows: number }> {
  const env = options.env ?? process.env;
  const home = options.home ?? homedir();
  const now = options.now ?? new Date();
  const migrationsFolder = options.migrationsFolder ?? join(process.cwd(), 'lib', 'db', 'migrations');
  const access = localEngine(options.url, env, home);
  if (!access) throw new BackupError('La restauration se fait sur l’ordinateur du moteur PostgreSQL d’Aumatly (« npm run demarrer » l’a créé).');
  if (options.appPort && await portInUse(options.appPort)) throw new BackupError('Aumatly tourne encore : arrêtez-le (Ctrl+C dans sa fenêtre) avant de restaurer.');
  const key = loadKey(backupPaths(env, home).keyFile, env);
  const admin = postgres(engineUrl(access, { database: 'postgres', role: access.admin }), { max: 1, ...quiet });
  const live = access.database;
  const incoming = `${live}_restauration`;
  const previous = `${live}_avant_${now.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '_')}`;
  try {
    const [{ others }] = await admin<{ others: number }[]>`select count(*)::int as others from pg_stat_activity where datname = ${live}`;
    if (others > 0) throw new BackupError('Des connexions à la base sont encore ouvertes (Aumatly, worker Temporal…) : arrêtez Aumatly avant de restaurer.');
    await admin.unsafe(`drop database if exists ${quoteIdent(incoming)} with (force)`);
    await admin.unsafe(`create database ${quoteIdent(incoming)} owner ${quoteIdent(access.app.user)}`);
    const target = postgres(engineUrl(access, { database: incoming }), { max: 2, prepare: false, ...quiet });
    let rows = 0;
    try {
      rows = (await restoreBackup(target, options.file, key, { migrationsFolder })).rows;
    } catch (error) {
      await target.end();
      await admin.unsafe(`drop database if exists ${quoteIdent(incoming)} with (force)`);
      throw error;
    }
    await target.end();
    await admin.unsafe(`alter database ${quoteIdent(live)} rename to ${quoteIdent(previous)}`);
    await admin.unsafe(`alter database ${quoteIdent(incoming)} rename to ${quoteIdent(live)}`);
    return { previous, rows };
  } finally {
    await admin.end();
  }
}
