import { drizzle as drizzlePostgres } from 'drizzle-orm/postgres-js';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { PGlite } from '@electric-sql/pglite';
import postgres from 'postgres';
import * as schema from './schema';
import dotenv from 'dotenv';

dotenv.config();

type Database = ReturnType<typeof drizzlePostgres<typeof schema>>;

// POSTGRES_URL : le moteur PostgreSQL d'Aumatly (écrit par « npm run demarrer »), ou une base PostgreSQL externe.
// Sans POSTGRES_URL (tests, essai rapide) : base PGlite de secours dans ./.data/pglite.
export const usingLocalDatabase = !process.env.POSTGRES_URL;
export const LOCAL_DATABASE_DIR = process.env.PGLITE_DIR || './.data/pglite';

const globalForDb = globalThis as unknown as { __db?: Database };

/** Base PostgreSQL (moteur d'Aumatly ou base externe) par postgres.js. */
export function postgresDatabase(url: string): Database {
  const client = postgres(url, { prepare: false });
  const database = drizzlePostgres(client, { schema });
  // Drizzle laisse passer les dates telles quelles (il convertit lui-même celles de ses colonnes) : une date JavaScript
  // placée dans une expression SQL libre ferait échouer la requête. Elle part au format ISO, avec son fuseau.
  const isoDate = (value: unknown) => (value instanceof Date ? value.toISOString() : value);
  for (const type of [1082, 1114, 1184]) client.options.serializers[type] = isoDate; // date, timestamp, timestamptz
  return database;
}

function createDatabase(): Database {
  if (process.env.POSTGRES_URL) return postgresDatabase(process.env.POSTGRES_URL);
  // Les dates sans fuseau sont lues comme de l'UTC : la session écrit en UTC, comme le moteur d'Aumatly
  // (scripts/moteur-postgres.mjs). Sinon PGlite prend le fuseau de la machine, et chaque heure affichée a une heure de
  // trop à Paris. Cette commande passe avant toute requête : PGlite les exécute dans l'ordre.
  const client = new PGlite(LOCAL_DATABASE_DIR);
  client.exec("SET TIME ZONE 'UTC'").catch(() => {});
  // Même API de requêtes que postgres-js : on l'expose sous le même type.
  return drizzlePglite(client, { schema }) as unknown as Database;
}

/** Ouverture paresseuse : rien n'est ouvert tant qu'aucune requête n'est faite (build, imports). */
export function getDb(): Database {
  if (!globalForDb.__db) globalForDb.__db = createDatabase();
  return globalForDb.__db;
}

export const db = new Proxy({} as Database, {
  get(_target, property) {
    const database = getDb();
    const value = Reflect.get(database, property, database);
    return typeof value === 'function' ? value.bind(database) : value;
  },
});
