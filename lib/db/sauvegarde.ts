/**
 * Sauvegardes du moteur PostgreSQL d'Aumatly, sans pg_dump (les binaires embarqués ne l'ont pas).
 *
 * - Export cohérent : une seule transaction en lecture seule (instantané), toutes les tables du schéma public en
 *   COPY texte, triées par clé primaire, dans l'ordre des clés étrangères, avec une empreinte SHA-256 par table.
 * - Compressé (gzip) puis chiffré (AES-256-GCM, clé de 32 octets gardée hors du dossier des sauvegardes) : une copie
 *   hors machine ne révèle rien, et la moindre altération est détectée.
 * - Restauration dans une base neuve : migrations du code, puis données, compteurs remis à niveau, et relecture
 *   octet par octet de chaque table avant validation. Rien n'est gardé si la vérification échoue.
 *
 * Format du fichier : « AUMATLY-SAUVEGARDE 1 » + en-tête JSON (lisibles, authentifiés) + données chiffrées + étiquette
 * GCM de 16 octets. Données en clair : « AUMATLY-DONNEES 1 », puis par table « --table {…} », ses lignes COPY et « \. »,
 * enfin « --fin {manifeste} ».
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { closeSync, createReadStream, createWriteStream, openSync, readSync, renameSync, rmSync, statSync } from 'node:fs';
import { PassThrough, Readable, Transform, type Writable } from 'node:stream';
import { finished, pipeline } from 'node:stream/promises';
import { createGunzip, createGzip } from 'node:zlib';
import type postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';

type Sql = postgres.Sql | postgres.TransactionSql;

const MAGIC = 'AUMATLY-SAUVEGARDE 1\n';
const PAYLOAD_MAGIC = 'AUMATLY-DONNEES 1';
const TAG_BYTES = 16;
const END_OF_DATA = '\\.';

export type TableManifest = { name: string; columns: string[]; rows: number; sha256: string };
export type BackupManifest = { format: 1; createdAt: string; postgres: string; migrations: string[]; tables: TableManifest[] };
export type RestoreResult = { manifest: BackupManifest; identical: boolean; tables: number; rows: number };

/** Erreur expliquée en français, sans donnée de la base. */
export class BackupError extends Error {}

// ── Clé ───────────────────────────────────────────────────────────────────────────────────────

export const newBackupKey = () => randomBytes(32);

/** Identifiant public de la clé (empreinte tronquée) : dit si une sauvegarde a été faite avec cette clé. */
export const keyId = (key: Buffer) => createHash('sha256').update(key).digest('hex').slice(0, 16);

export function parseKey(text: string): Buffer {
  const key = Buffer.from(text.trim(), 'base64');
  if (key.length !== 32) throw new BackupError('Clé de sauvegarde illisible : 32 octets en base64 attendus.');
  return key;
}

// ── Rétention ─────────────────────────────────────────────────────────────────────────────────

const DAY = 86_400_000;

/**
 * Garde la plus récente de chacun des 7 derniers jours et de chacune des 4 semaines précédentes (la plus récente de
 * toutes est toujours gardée) ; le reste peut être supprimé.
 */
export function retention(files: { name: string; createdAt: Date }[], now: Date): { keep: string[]; remove: string[] } {
  const sorted = [...files].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || a.name.localeCompare(b.name));
  const keep = new Set<string>();
  if (sorted[0]) keep.add(sorted[0].name);
  const days = new Set<string>();
  const weeks = new Set<number>();
  for (const file of sorted) {
    const day = file.createdAt.toISOString().slice(0, 10);
    const ageDays = (now.getTime() - file.createdAt.getTime()) / DAY;
    if (ageDays < 7 && !days.has(day)) { days.add(day); keep.add(file.name); }
    const week = Math.floor(ageDays / 7);
    if (week <= 4 && !weeks.has(week)) { weeks.add(week); keep.add(file.name); }
  }
  return { keep: sorted.filter((f) => keep.has(f.name)).map((f) => f.name), remove: sorted.filter((f) => !keep.has(f.name)).map((f) => f.name) };
}

// ── Lecture de la structure ───────────────────────────────────────────────────────────────────

const ident = (name: string) => `"${name.replace(/"/g, '""')}"`;

/** Sortie COPY identique d'une base à l'autre (dates, nombres, octets). */
const STABLE_OUTPUT = [
  "set local datestyle = 'ISO, YMD'",
  "set local timezone = 'UTC'",
  "set local intervalstyle = 'postgres'",
  'set local extra_float_digits = 3',
  "set local bytea_output = 'hex'",
];

type TableInfo = { name: string; columns: string[]; order: string[] };

/** Tables du schéma public, parents avant enfants (ordre des clés étrangères), colonnes écrites seulement. */
async function tablesInDependencyOrder(sql: Sql): Promise<TableInfo[]> {
  const tables = (await sql<{ name: string }[]>`
    select table_name as name from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name`).map((row) => row.name);
  const columns = await sql<{ table: string; column: string }[]>`
    select table_name as table, column_name as column from information_schema.columns
    where table_schema = 'public' and is_generated = 'NEVER' order by table_name, ordinal_position`;
  const keys = await sql<{ table: string; column: string }[]>`
    select c.relname as table, a.attname as column
    from pg_index i
    join pg_class c on c.oid = i.indrelid
    join pg_namespace n on n.oid = c.relnamespace
    join lateral unnest(i.indkey) with ordinality as k(attnum, position) on true
    join pg_attribute a on a.attrelid = c.oid and a.attnum = k.attnum
    where n.nspname = 'public' and i.indisprimary
    order by c.relname, k.position`;
  const links = await sql<{ child: string; parent: string }[]>`
    select distinct child.relname as child, parent.relname as parent
    from pg_constraint f
    join pg_class child on child.oid = f.conrelid
    join pg_class parent on parent.oid = f.confrelid
    join pg_namespace n on n.oid = child.relnamespace
    where f.contype = 'f' and n.nspname = 'public' and child.relname <> parent.relname`;

  const parents = new Map(tables.map((name) => [name, new Set<string>()]));
  for (const link of links) if (parents.has(link.child) && parents.has(link.parent)) parents.get(link.child)!.add(link.parent);
  const ordered: string[] = [];
  const placed = new Set<string>();
  while (ordered.length < tables.length) {
    const ready = tables.filter((name) => !placed.has(name) && [...parents.get(name)!].every((parent) => placed.has(parent)));
    // Cycle entre tables (aucune aujourd'hui) : on garde l'ordre alphabétique pour le reste.
    const next = ready.length ? ready : tables.filter((name) => !placed.has(name));
    for (const name of next) { placed.add(name); ordered.push(name); }
  }
  return ordered.map((name) => {
    const own = columns.filter((row) => row.table === name).map((row) => row.column);
    const key = keys.filter((row) => row.table === name).map((row) => row.column);
    return { name, columns: own, order: key.length ? key : own };
  });
}

const exportQuery = (table: { name: string; columns: string[]; order: string[] }) =>
  `copy (select ${table.columns.map(ident).join(', ')} from ${ident(table.name)} order by ${table.order.map(ident).join(', ')}) to stdout`;

async function migrationHashes(sql: Sql): Promise<string[]> {
  const [{ present }] = await sql<{ present: boolean }[]>`select to_regclass('drizzle.__drizzle_migrations') is not null as present`;
  if (!present) return [];
  return (await sql<{ hash: string }[]>`select hash from drizzle.__drizzle_migrations order by created_at, id`).map((row) => row.hash);
}

const countLines = (chunk: Buffer) => { let n = 0; for (const byte of chunk) if (byte === 0x0a) n++; return n; };

// ── Export ────────────────────────────────────────────────────────────────────────────────────

function encryptor(key: Buffer, iv: Buffer, aad: Buffer) {
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(aad);
  return new Transform({
    transform(chunk: Buffer, _encoding, done) { done(null, cipher.update(chunk)); },
    flush(done) { this.push(cipher.final()); this.push(cipher.getAuthTag()); done(); },
  });
}

/** Écrit une sauvegarde chiffrée et cohérente de la base dans `file` (droits 600). */
export async function writeBackup(sql: postgres.Sql, key: Buffer, file: string, now = new Date()): Promise<BackupManifest> {
  const iv = randomBytes(12);
  const prefix = Buffer.from(`${MAGIC}${JSON.stringify({ algo: 'aes-256-gcm', iv: iv.toString('base64'), keyId: keyId(key), createdAt: now.toISOString() })}\n`);
  const manifest: BackupManifest = { format: 1, createdAt: now.toISOString(), postgres: '', migrations: [], tables: [] };
  const partial = `${file}.partiel`;
  try {
    await sql.begin('isolation level repeatable read read only', async (tx) => {
      for (const setting of STABLE_OUTPUT) await tx.unsafe(setting);
      manifest.postgres = String((await tx`show server_version`)[0]?.server_version ?? '');
      manifest.migrations = await migrationHashes(tx);
      const tables = await tablesInDependencyOrder(tx);
      async function* payload() {
        yield `${PAYLOAD_MAGIC}\n`;
        for (const table of tables) {
          yield `--table ${JSON.stringify({ name: table.name, columns: table.columns })}\n`;
          const hash = createHash('sha256');
          let rows = 0;
          for await (const chunk of await tx.unsafe(exportQuery(table)).readable()) {
            hash.update(chunk as Buffer);
            rows += countLines(chunk as Buffer);
            yield chunk as Buffer;
          }
          yield `${END_OF_DATA}\n`;
          manifest.tables.push({ name: table.name, columns: table.columns, rows, sha256: hash.digest('hex') });
        }
        yield `--fin ${JSON.stringify(manifest)}\n`;
      }
      const out = createWriteStream(partial, { mode: 0o600 });
      out.write(prefix);
      await pipeline(Readable.from(payload(), { objectMode: false }), createGzip(), encryptor(key, iv, prefix), out);
    });
    renameSync(partial, file);
    return manifest;
  } catch (error) {
    rmSync(partial, { force: true });
    throw error;
  }
}

// ── Lecture ───────────────────────────────────────────────────────────────────────────────────

type Header = { algo: string; iv: string; keyId: string; createdAt: string };

/** Vérifie l'en-tête et la clé, puis rend les données déchiffrées (l'altération éventuelle lève à la fin). */
export function openBackup(file: string, key: Buffer): { header: Header; payload: Readable } {
  const size = statSync(file).size;
  const fd = openSync(file, 'r');
  let header: Header;
  let dataStart: number;
  let aad: Buffer;
  const tag = Buffer.alloc(TAG_BYTES);
  try {
    const head = Buffer.alloc(Math.min(size, 4096));
    readSync(fd, head, 0, head.length, 0);
    if (head.subarray(0, MAGIC.length).toString() !== MAGIC) throw new BackupError('Ce fichier n’est pas une sauvegarde Aumatly.');
    const end = head.indexOf(0x0a, MAGIC.length);
    if (end < 0) throw new BackupError('En-tête de la sauvegarde illisible.');
    try { header = JSON.parse(head.subarray(MAGIC.length, end).toString()) as Header; } catch { throw new BackupError('En-tête de la sauvegarde illisible.'); }
    if (header.algo !== 'aes-256-gcm') throw new BackupError(`Chiffrement inconnu : ${header.algo}.`);
    if (header.keyId !== keyId(key)) throw new BackupError('Cette sauvegarde a été chiffrée avec une autre clé.');
    dataStart = end + 1;
    aad = head.subarray(0, dataStart);
    if (size < dataStart + TAG_BYTES) throw new BackupError('Sauvegarde incomplète.');
    readSync(fd, tag, 0, TAG_BYTES, size - TAG_BYTES);
  } finally {
    closeSync(fd);
  }
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(header.iv, 'base64'));
  decipher.setAAD(aad);
  decipher.setAuthTag(tag);
  const payload = new PassThrough();
  const body = size - TAG_BYTES > dataStart ? createReadStream(file, { start: dataStart, end: size - TAG_BYTES - 1 }) : Readable.from([]);
  const gunzip = createGunzip();
  // Toute erreur en route (étiquette GCM fausse, données compressées illisibles) arrive au lecteur comme BackupError.
  const fail = (error: Error) => {
    body.destroy();
    decipher.destroy();
    gunzip.destroy();
    payload.destroy(error instanceof BackupError ? error : new BackupError(`Sauvegarde altérée ou incomplète (${error.message}).`));
  };
  body.on('error', fail);
  decipher.on('error', fail);
  gunzip.on('error', fail);
  payload.on('close', () => body.destroy());
  body.pipe(decipher).pipe(gunzip).pipe(payload);
  return { header, payload };
}

/** Lignes d'un flux (octets), sans les décoder : les données COPY restent intactes. */
async function* lines(stream: Readable): AsyncGenerator<Buffer> {
  let rest = Buffer.alloc(0);
  for await (const chunk of stream) {
    let data = rest.length ? Buffer.concat([rest, chunk as Buffer]) : (chunk as Buffer);
    let start = 0;
    for (let index = data.indexOf(0x0a); index >= 0; index = data.indexOf(0x0a, start)) {
      yield data.subarray(start, index);
      start = index + 1;
    }
    rest = Buffer.from(data.subarray(start));
    data = rest;
  }
  if (rest.length) yield rest;
}

// ── Restauration ──────────────────────────────────────────────────────────────────────────────

async function writeLine(writable: Writable, line: Buffer) {
  if (!writable.write(Buffer.concat([line, Buffer.from('\n')]))) await new Promise((resolve) => writable.once('drain', resolve));
}

/** Garde seulement les colonnes connues de la base cible (sauvegarde d'une version plus ancienne). */
const pick = (line: Buffer, indexes: number[]) => {
  const fields: Buffer[] = [];
  let start = 0;
  for (let index = line.indexOf(0x09); index >= 0; index = line.indexOf(0x09, start)) { fields.push(line.subarray(start, index)); start = index + 1; }
  fields.push(line.subarray(start));
  return Buffer.from(indexes.map((i) => fields[i]!.toString('latin1')).join('\t'), 'latin1');
};

async function tableColumns(sql: Sql): Promise<Map<string, string[]>> {
  const rows = await sql<{ table: string; column: string }[]>`
    select table_name as table, column_name as column from information_schema.columns
    where table_schema = 'public' and is_generated = 'NEVER' order by table_name, ordinal_position`;
  const map = new Map<string, string[]>();
  for (const row of rows) map.set(row.table, [...(map.get(row.table) ?? []), row.column]);
  return map;
}

const isEndOfData = (line: Buffer) => line.length === 2 && line[0] === 0x5c && line[1] === 0x2e; // « \. »

/**
 * Lit toute la sauvegarde (authenticité vérifiée de bout en bout par l'étiquette GCM) et rend son manifeste, sans
 * rien écrire : un fichier altéré ou tronqué est refusé avant de toucher à une base.
 */
export async function inspectBackup(file: string, key: Buffer): Promise<BackupManifest> {
  const { payload } = openBackup(file, key);
  let manifest: BackupManifest | null = null;
  let first = true;
  let inData = false;
  for await (const line of lines(payload)) {
    if (first) {
      if (line.toString() !== PAYLOAD_MAGIC) throw new BackupError('Contenu de la sauvegarde illisible.');
      first = false;
    } else if (inData) {
      if (isEndOfData(line)) inData = false;
    } else if (line.subarray(0, 8).toString() === '--table ') {
      inData = true;
    } else if (line.subarray(0, 6).toString() === '--fin ') {
      manifest = JSON.parse(line.subarray(6).toString()) as BackupManifest;
    }
  }
  if (!manifest || inData) throw new BackupError('Sauvegarde incomplète : la fin du fichier manque.');
  return manifest;
}

type CopyTarget = { name: string; writable: Writable; refused: () => Error | null };

/**
 * Ouvre un COPY … FROM STDIN en gardant l'erreur que la base renverrait : postgres.js ne la transmet pas une fois le
 * flux terminé (contrôle des clés étrangères en fin de commande, par exemple).
 */
async function openCopy(tx: postgres.TransactionSql, name: string, columns: string[]): Promise<CopyTarget> {
  const query = tx.unsafe(`copy ${ident(name)} (${columns.map(ident).join(', ')}) from stdin`) as unknown as {
    reject: (error: Error) => void; writable: () => Promise<Writable>;
  };
  let refused: Error | null = null;
  const reject = query.reject;
  query.reject = (error) => { refused = error; reject(error); };
  return { name, writable: await query.writable(), refused: () => refused };
}

/** Termine le COPY et vérifie que la base l'a accepté. */
async function closeCopy(tx: postgres.TransactionSql, copy: CopyTarget) {
  const finalStarted = new Promise<void>((resolve) => {
    const writable = copy.writable as Writable & { _final: (callback: (error?: Error | null) => void) => void };
    const final = writable._final.bind(writable);
    writable._final = (callback) => { final(callback); resolve(); };
  });
  copy.writable.end();
  await finalStarted; // fin du COPY envoyée : la connexion accepte la requête suivante
  try {
    await tx`select 1`; // passe après le COPY ; échoue si la base l'a refusé (transaction annulée)
  } catch (error) {
    const cause = copy.refused() ?? (error as Error);
    throw new BackupError(`La table ${copy.name} n’a pas pu être restaurée : ${cause.message}`);
  }
  await finished(copy.writable);
}

/**
 * Restaure une sauvegarde dans une base NEUVE (vide) : authenticité vérifiée, migrations du code, données (celles que
 * les migrations ont posées sont remplacées), compteurs, puis relecture. Tout ou rien : la moindre erreur annule tout.
 * Le client reçoit les convertisseurs de Drizzle (comme les bases de l'application).
 */
export async function restoreBackup(sql: postgres.Sql, file: string, key: Buffer, options: { migrationsFolder: string }): Promise<RestoreResult> {
  const manifest = await inspectBackup(file, key); // clé et fichier vérifiés avant de toucher à la base
  const [{ count }] = await sql<{ count: number }[]>`select count(*)::int as count from information_schema.tables where table_schema = 'public'`;
  if (count > 0) throw new BackupError('La base cible n’est pas vide : la restauration se fait toujours dans une base neuve.');
  await migrate(drizzle(sql), { migrationsFolder: options.migrationsFolder });

  return sql.begin(async (tx) => {
    for (const setting of STABLE_OUTPUT) await tx.unsafe(setting);
    const target = await tableColumns(tx);
    // Lignes posées par les migrations (profils d'exécution…) : remplacées par l'état sauvegardé.
    const replaced = manifest.tables.map((table) => table.name).filter((name) => target.has(name));
    if (replaced.length) await tx.unsafe(`truncate ${replaced.map(ident).join(', ')} restart identity cascade`);

    const { payload } = openBackup(file, key);
    let section: { copy: CopyTarget | null; indexes: number[] | null } | null = null;
    let first = true;
    try {
      for await (const line of lines(payload)) {
        if (first) { first = false; continue; } // en-tête des données, déjà vérifié
        if (section) {
          if (isEndOfData(line)) {
            if (section.copy) await closeCopy(tx, section.copy);
            section = null;
          } else if (section.copy) {
            await writeLine(section.copy.writable, section.indexes ? pick(line, section.indexes) : line);
          }
          continue;
        }
        if (line.subarray(0, 8).toString() !== '--table ') continue;
        const { name, columns } = JSON.parse(line.subarray(8).toString()) as { name: string; columns: string[] };
        const known = target.get(name);
        if (!known) { section = { copy: null, indexes: null }; continue; } // table disparue du schéma : ignorée
        const shared = columns.filter((column) => known.includes(column));
        const indexes = shared.length === columns.length ? null : shared.map((column) => columns.indexOf(column));
        section = { copy: await openCopy(tx, name, shared), indexes };
      }
    } catch (error) {
      // COPY interrompu ou refusé : fermé côté base (message ignoré par PostgreSQL s'il était déjà fini), puis la
      // transaction est annulée. L'erreur est rendue une seule fois, par la promesse.
      const writable = section?.copy?.writable;
      if (writable && !writable.destroyed) { writable.on('error', () => {}); writable.destroy(); }
      throw error;
    }

    // Compteurs : repartent après les identifiants restaurés.
    const serials = await tx<{ table: string; column: string }[]>`
      select table_name as table, column_name as column from information_schema.columns
      where table_schema = 'public' and column_default like 'nextval(%'`;
    for (const { table, column } of serials) {
      await tx.unsafe(`select setval(pg_get_serial_sequence($1, $2), coalesce((select max(${ident(column)}) from ${ident(table)}), 1),
        (select max(${ident(column)}) from ${ident(table)}) is not null)`, [table, column]);
    }

    // Vérification : même schéma → chaque table relue à l'octet près ; schéma plus récent → mêmes nombres de lignes.
    const sameSchema = JSON.stringify(manifest.migrations) === JSON.stringify(await migrationHashes(tx));
    const tables = await tablesInDependencyOrder(tx);
    let identical = sameSchema;
    let rows = 0;
    for (const expected of manifest.tables) {
      rows += expected.rows;
      const table = tables.find((t) => t.name === expected.name);
      if (!table) { identical = false; continue; }
      if (sameSchema && JSON.stringify(table.columns) === JSON.stringify(expected.columns)) {
        const hash = createHash('sha256');
        for await (const chunk of await tx.unsafe(exportQuery(table)).readable()) hash.update(chunk as Buffer);
        if (hash.digest('hex') !== expected.sha256) throw new BackupError(`Vérification échouée : la table ${expected.name} relue ne correspond pas à la sauvegarde.`);
      } else {
        identical = false;
        const [{ n }] = await tx.unsafe(`select count(*)::int as n from ${ident(expected.name)}`) as unknown as { n: number }[];
        if (n !== expected.rows) throw new BackupError(`Vérification échouée : ${n} ligne(s) dans ${expected.name} au lieu de ${expected.rows}.`);
      }
    }
    return { manifest, identical, tables: manifest.tables.length, rows };
  });
}
