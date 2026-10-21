import { migrate as migratePostgres } from 'drizzle-orm/postgres-js/migrator';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import { mkdir } from 'node:fs/promises';
import { getDb, LOCAL_DATABASE_DIR, usingLocalDatabase } from './drizzle';

const migrationsFolder = './lib/db/migrations';

async function main() {
  if (usingLocalDatabase) await mkdir(LOCAL_DATABASE_DIR, { recursive: true });
  const db = getDb();
  if (usingLocalDatabase) await migratePglite(db as never, { migrationsFolder });
  else await migratePostgres(db, { migrationsFolder });
  console.log(`Migrations appliquées (${usingLocalDatabase ? `base locale ${LOCAL_DATABASE_DIR}` : 'POSTGRES_URL'}).`);
  process.exit(0);
}

main().catch((error) => {
  console.error('Échec des migrations :', error);
  process.exit(1);
});
