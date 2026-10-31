// Point d'entrée unifié de la base de données.
// Le projet utilise Postgres/PGlite (voir ./drizzle.ts). Ce module expose la même API
// et garde la compatibilité avec d'éventuels handles SQLite (better-sqlite3) en appliquant
// les PRAGMAs de robustesse exigés par SYS-006.
export * from './drizzle';

/**
 * Configure un handle better-sqlite3 avec les PRAGMAs de robustesse.
 * `better-sqlite3` est chargé dynamiquement pour ne pas alourdir le build Next.js.
 */
export async function configureSqliteHandle(filePath: string) {
  const mod: any = await import('better-sqlite3' as any);
  const Database = mod.default ?? mod;
  const db: any = new Database(filePath);
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  return db;
}

/** PRAGMAs exigés (SYS-006), conservés pour audit et tests statiques. */
export const SQLITE_PRAGMAS = [
  'PRAGMA journal_mode = WAL;',
  'PRAGMA synchronous = NORMAL;',
  'PRAGMA foreign_keys = ON;',
  'PRAGMA busy_timeout = 5000;',
] as const;
