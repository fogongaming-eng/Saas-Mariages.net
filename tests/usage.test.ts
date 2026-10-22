import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '../lib/db/schema';
import { consumeUsage, releaseUsage } from '../lib/leads/usage';

async function setup() {
  const database = drizzle(new PGlite(), { schema });
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  const [teamA] = await database.insert(schema.teams).values({ name: 'Studio A' }).returning();
  const [teamB] = await database.insert(schema.teams).values({ name: 'Studio B' }).returning();
  return { database, teamA: teamA!.id, teamB: teamB!.id };
}

test('le quota de brouillons IA s’applique même au modèle local et isole les équipes', async () => {
  const { database, teamA, teamB } = await setup();
  assert.equal(await consumeUsage(teamA, 'aiDrafts', 1, database as never), true);
  assert.equal(await consumeUsage(teamA, 'aiDrafts', 1, database as never), false);
  assert.equal(await consumeUsage(teamB, 'aiDrafts', 1, database as never), true);
});

test('les requêtes simultanées ne dépassent pas le quota', async () => {
  const { database, teamA } = await setup();
  const results = await Promise.all([
    consumeUsage(teamA, 'aiDrafts', 1, database as never),
    consumeUsage(teamA, 'aiDrafts', 1, database as never),
  ]);
  assert.equal(results.filter(Boolean).length, 1);
});

test('un traitement échoué peut libérer son quota sans passer sous zéro', async () => {
  const { database, teamA } = await setup();
  await releaseUsage(teamA, 'aiDrafts', database as never);
  assert.equal(await consumeUsage(teamA, 'aiDrafts', 1, database as never), true);
  await releaseUsage(teamA, 'aiDrafts', database as never);
  await releaseUsage(teamA, 'aiDrafts', database as never);
  assert.equal(await consumeUsage(teamA, 'aiDrafts', 1, database as never), true);
});
