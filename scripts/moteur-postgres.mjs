// Moteur PostgreSQL d'Aumatly : un vrai serveur PostgreSQL 17, créé, lancé et arrêté par Aumatly lui-même.
// Aucun compte chez un tiers, aucun mot de passe à saisir, ni mise en pause ni quota. Les données restent sur
// l'ordinateur ou le serveur qui fait tourner Aumatly (~/.aumatly/postgres), hors du dossier du code : une copie
// du dossier retrouve la même base. Binaires : paquets npm @embedded-postgres/<système>-<processeur> (licence MIT).
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';

// Deux rôles séparés : l'administrateur du moteur (crée la base et les rôles) et l'application (propriétaire de sa
// base, sans droits de super-utilisateur). L'application n'utilise jamais le rôle administrateur.
export const ADMIN_USER = 'aumatly_admin';
export const APP_USER = 'aumatly';
export const ENGINE_DATABASE = 'aumatly';
export const FIRST_PORT = 5433; // 5432 est souvent pris par un autre PostgreSQL

/**
 * Dossier du moteur (données, accès, journal).
 * @param {Record<string, string | undefined>} [env]
 * @param {string} [home]
 */
export function engineDir(env = process.env, home = homedir()) {
  return env.AUMATLY_POSTGRES_DIR || join(home, '.aumatly', 'postgres');
}

export function platformPackage(platform = process.platform, arch = process.arch) {
  return `@embedded-postgres/${platform}-${arch}`;
}

/** Dossier « native » (bin, lib, share) des binaires installés par npm, ou null s'il manque. */
export function findNative(cwd = process.cwd(), pkg = platformPackage()) {
  const native = join(cwd, 'node_modules', pkg, 'native');
  return existsSync(join(native, 'bin')) ? native : null;
}

/**
 * Recrée les liens des bibliothèques (libz.1.dylib → libz.1.3.2.dylib…). npm les crée d'habitude par un script
 * d'installation que les versions récentes de npm peuvent bloquer ; sans eux, PostgreSQL ne démarre pas.
 */
export function hydrateSymlinks(native) {
  let links = [];
  try { links = JSON.parse(readFileSync(join(native, 'pg-symlinks.json'), 'utf8')); } catch { return 0; }
  const root = dirname(native);
  let created = 0;
  for (const { source, target } of links) {
    const from = resolve(root, source);
    const to = resolve(root, target);
    if (!from.startsWith(root + sep) || !to.startsWith(root + sep) || !existsSync(from)) continue;
    if (existsSync(to)) continue;
    try { if (lstatSync(to).isSymbolicLink()) rmSync(to); } catch { /* absent */ }
    try { symlinkSync(relative(dirname(to), from), to); created += 1; } catch { /* dossier en lecture seule */ }
  }
  return created;
}

function ensureExecutable(file) {
  const { mode } = statSync(file);
  if ((mode & 0o111) !== 0o111) chmodSync(file, mode | 0o111);
}

/** Accès au moteur (mots de passe générés à la création), lisible par le seul utilisateur de l'ordinateur. */
export function readAccess(dir) {
  try {
    const access = JSON.parse(readFileSync(join(dir, 'acces.json'), 'utf8'));
    const valid = (role) => role && typeof role.user === 'string' && typeof role.password === 'string' && role.password.length > 0;
    return valid(access.admin) && valid(access.app) && access.database && Number.isInteger(access.port) ? access : null;
  } catch {
    return null;
  }
}

export function writeAccess(dir, access) {
  const file = join(dir, 'acces.json');
  writeFileSync(file, `${JSON.stringify(access, null, 2)}\n`, { mode: 0o600 });
  try { chmodSync(file, 0o600); } catch { /* Windows */ }
}

/** Adresse de connexion de l'application (rôle sans droits d'administration). */
export function engineUrl(access, { database = access.database, role = access.app } = {}) {
  return `postgresql://${role.user}:${encodeURIComponent(role.password)}@127.0.0.1:${access.port}/${database}`;
}

const secret = () => randomBytes(24).toString('base64url');

/** Adresse d'une base sur cette machine (le moteur) plutôt qu'une base externe. */
export function isLocalDatabaseUrl(url) {
  try {
    return ['127.0.0.1', 'localhost', '[::1]', '::1'].includes(new URL(url).hostname);
  } catch {
    return false;
  }
}

export function portInUse(port, host = '127.0.0.1') {
  return new Promise((done) => {
    const socket = createConnection({ port, host });
    socket.once('connect', () => { socket.end(); done(true); });
    socket.once('error', () => done(false));
  });
}

export async function freePort(from = FIRST_PORT) {
  for (let port = from; port < from + 100; port++) if (!(await portInUse(port))) return port;
  throw new Error(`aucun port libre entre ${from} et ${from + 99}`);
}

const quoteConf = (value) => `'${String(value).replace(/'/g, "''")}'`;
const lastLines = (text, n = 4) => String(text ?? '').trim().split('\n').slice(-n).join(' ');

/** Réglages du moteur, réécrits à chaque démarrage (fichier inclus par postgresql.conf). */
function writeSettings(data, dir, port) {
  const lines = [
    '# Réglages du moteur Aumatly (réécrits à chaque démarrage : ne pas modifier ici)',
    "listen_addresses = '127.0.0.1'",
    `port = ${port}`,
    // Heure de la base en UTC, comme les données reprises et les tests : pas de décalage selon le fuseau du Mac.
    "timezone = 'UTC'",
    "log_timezone = 'UTC'",
  ];
  if (process.platform !== 'win32') lines.push(`unix_socket_directories = ${quoteConf(dir)}`);
  writeFileSync(join(data, 'aumatly.conf'), `${lines.join('\n')}\n`);
  const conf = join(data, 'postgresql.conf');
  const text = readFileSync(conf, 'utf8');
  if (!text.includes("include_if_exists = 'aumatly.conf'")) writeFileSync(conf, `${text.replace(/\n?$/, '\n')}include_if_exists = 'aumatly.conf'\n`);
}

/**
 * Crée le moteur la première fois, le démarre (ou reprend celui qui tourne déjà) et rend son adresse.
 * @param {{ cwd?: string, env?: Record<string, string | undefined>, log?: (line: string) => void }} [options]
 * @returns {Promise<{ url: string, port: number, dir: string, created: boolean, reused: boolean, stop: () => void }>}
 */
export async function startEngine({ cwd = process.cwd(), env = process.env, log = () => {} } = {}) {
  if (typeof process.getuid === 'function' && process.getuid() === 0) {
    throw new Error('PostgreSQL refuse de tourner en administrateur (root) : lancez Aumatly avec un utilisateur normal');
  }
  const native = findNative(cwd);
  if (!native) throw new Error(`binaires PostgreSQL absents (${platformPackage()}) : lancez « npm install »`);
  hydrateSymlinks(native);
  const bin = (name) => join(native, 'bin', process.platform === 'win32' ? `${name}.exe` : name);
  for (const name of ['initdb', 'pg_ctl', 'postgres']) ensureExecutable(bin(name));

  const dir = engineDir(env);
  const data = join(dir, 'data');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  let access = readAccess(dir);
  let created = false;
  if (!existsSync(join(data, 'PG_VERSION'))) {
    access = {
      port: await freePort(), database: ENGINE_DATABASE,
      admin: { user: ADMIN_USER, password: secret() }, app: { user: APP_USER, password: secret() },
    };
    const pwfile = join(dir, '.initdb-mdp');
    writeFileSync(pwfile, `${access.admin.password}\n`, { mode: 0o600 });
    const init = spawnSync(bin('initdb'), [
      '-D', data, '-U', access.admin.user, '--auth=scram-sha-256', `--pwfile=${pwfile}`,
      '--encoding=UTF8', '--locale-provider=builtin', '--builtin-locale=C.UTF-8', '--locale=C',
    ], { encoding: 'utf8' });
    rmSync(pwfile, { force: true });
    if (init.status !== 0) throw new Error(`création de la base impossible : ${lastLines(init.stderr || init.stdout || init.error?.message)}`);
    writeAccess(dir, access);
    created = true;
    log('  ✓ Moteur PostgreSQL créé (première fois)');
  }
  if (!access) throw new Error(`accès au moteur introuvable (${join(dir, 'acces.json')}) : la base existe mais son mot de passe a été effacé`);

  const running = spawnSync(bin('pg_ctl'), ['status', '-D', data], { encoding: 'utf8' }).status === 0;
  if (!running) {
    if (await portInUse(access.port)) {
      access.port = await freePort(access.port + 1);
      writeAccess(dir, access);
    }
    writeSettings(data, dir, access.port);
    const start = spawnSync(bin('pg_ctl'), ['start', '-D', data, '-l', join(dir, 'postgres.log'), '-w', '-t', '60'], { encoding: 'utf8' });
    if (start.status !== 0) {
      throw new Error(`démarrage impossible : ${lastLines(start.stderr || start.stdout)} (journal : ${join(dir, 'postgres.log')})`);
    }
  }

  // Rôle de l'application et sa base : créés une fois ; mot de passe du rôle réaligné sur acces.json à chaque démarrage.
  const { default: postgres } = await import('postgres');
  const admin = postgres(engineUrl(access, { database: 'postgres', role: access.admin }), { max: 1, connect_timeout: 10, onnotice: () => {} });
  const role = `"${access.app.user.replace(/"/g, '""')}"`;
  const password = `'${access.app.password.replace(/'/g, "''")}'`;
  try {
    const [hasRole] = await admin`select 1 as present from pg_roles where rolname = ${access.app.user}`;
    await admin.unsafe(hasRole
      ? `alter role ${role} with login nosuperuser nocreatedb nocreaterole password ${password}`
      : `create role ${role} with login nosuperuser nocreatedb nocreaterole password ${password}`);
    const [hasDatabase] = await admin`select 1 as present from pg_database where datname = ${access.database}`;
    if (!hasDatabase) await admin.unsafe(`create database "${access.database.replace(/"/g, '""')}" owner ${role}`);
  } finally {
    await admin.end({ timeout: 2 }).catch(() => {});
  }

  return {
    url: engineUrl(access),
    port: access.port,
    dir,
    created,
    reused: running,
    stop: () => { spawnSync(bin('pg_ctl'), ['stop', '-D', data, '-m', 'fast', '-w', '-t', '30'], { encoding: 'utf8' }); },
  };
}
