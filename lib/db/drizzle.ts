import { drizzle as drizzlePostgres } from 'drizzle-orm/postgres-js';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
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

function createDatabase(): Database {
  if (process.env.POSTGRES_URL) {
    return drizzlePostgres(postgres(process.env.POSTGRES_URL, { prepare: false }), { schema });
  }
  // Même API de requêtes que postgres-js : on l'expose sous le même type.
  return drizzlePglite(LOCAL_DATABASE_DIR, { schema }) as unknown as Database;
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
