import { sql } from 'drizzle-orm';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { migrate as migratePostgres } from 'drizzle-orm/postgres-js/migrator';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import { mkdir } from 'node:fs/promises';
import { getDb, LOCAL_DATABASE_DIR, usingLocalDatabase } from './drizzle';
import { checkMigrationHistory } from './migration-check';

const migrationsFolder = './lib/db/migrations';

async function main() {
  if (usingLocalDatabase) await mkdir(LOCAL_DATABASE_DIR, { recursive: true });
  const db = getDb();
  // Historique déjà appliqué (vide pour une base neuve) comparé aux migrations de ce code.
  let applied: string[] = [];
  try {
    const result = (await db.execute(sql`select hash from drizzle.__drizzle_migrations order by id`)) as unknown;
    const rows = (Array.isArray(result) ? result : (result as { rows?: unknown[] }).rows ?? []) as { hash: string }[];
    applied = rows.map((row) => row.hash);
  } catch { /* table absente : base neuve */ }
  const check = checkMigrationHistory(applied, readMigrationFiles({ migrationsFolder }).map((migration) => migration.hash));
  if (!check.ok) {
    console.error(check.message);
    process.exit(1);
  }
  if (usingLocalDatabase) await migratePglite(db as never, { migrationsFolder });
  else await migratePostgres(db, { migrationsFolder });
  console.log(`Migrations appliquées (${usingLocalDatabase ? `base locale ${LOCAL_DATABASE_DIR}` : 'POSTGRES_URL'}).`);
  process.exit(0);
}

main().catch((error) => {
  console.error('Échec des migrations :', error);
  process.exit(1);
});
