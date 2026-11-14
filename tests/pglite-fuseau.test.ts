/**
 * Base locale de secours (PGlite) : les colonnes « timestamp » sans fuseau sont lues comme de l'UTC par Drizzle. PGlite
 * prenait le fuseau de la machine (Paris) : une heure de trop partout (Journal, « Activé le … à … »). Comme le moteur
 * d'Aumatly (`scripts/moteur-postgres.mjs`, timezone = 'UTC'), la session PGlite écrit maintenant en UTC.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('base locale : les dates sans fuseau sont écrites en UTC, quel que soit le fuseau de la machine', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'aumatly-fuseau-'));
  process.env.TZ = 'Europe/Paris';
  process.env.PGLITE_DIR = dir;
  // Vide plutôt qu'absente : un fichier .env ne la remplit pas.
  process.env.POSTGRES_URL = '';
  const { getDb } = await import('../lib/db/drizzle');
  const { sql } = await import('drizzle-orm');
  const db = getDb() as unknown as { execute: (query: unknown) => Promise<{ rows: { tz: string; wall: string }[] }>; $client: { close: () => Promise<void> } };
  try {
    const { rows } = await db.execute(sql`select current_setting('TimeZone') as tz, (now()::timestamp)::text as wall`);
    assert.equal(rows[0]!.tz, 'UTC');
    const written = new Date(`${rows[0]!.wall.replace(' ', 'T')}Z`);
    assert.ok(Math.abs(written.getTime() - Date.now()) < 60_000, `heure écrite ${rows[0]!.wall} : celle d’UTC`);
  } finally {
    await db.$client.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
