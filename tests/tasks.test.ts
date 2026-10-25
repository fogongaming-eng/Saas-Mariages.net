import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '@/lib/db/schema';
import { createWorkTask, listWorkTasks, setWorkTaskDependencies, setWorkTaskStatus, WorkTaskError } from '@/lib/tasks/service';

test('tâches hiérarchiques : bloque les dépendances, refuse les cycles et isole les équipes', async (t) => {
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: './lib/db/migrations' });
  t.after(async () => { await client.close(); });
  const [teamA, teamB] = await db.insert(schema.teams).values([{ name: 'Studio A' }, { name: 'Studio B' }]).returning();
  assert.ok(teamA && teamB);

  const preparation = await createWorkTask(db as never, teamA.id, { title: 'Préparer le dossier' });
  const subtask = await createWorkTask(db as never, teamA.id, { title: 'Réunir les pièces', parentId: preparation.id });
  const delivery = await createWorkTask(db as never, teamA.id, { title: 'Envoyer le dossier', dependsOnTaskIds: [preparation.id] });

  await assert.rejects(
    createWorkTask(db as never, teamA.id, { title: 'Boucle parent', parentId: preparation.id, dependsOnTaskIds: [preparation.id] }),
    WorkTaskError,
  );
  await assert.rejects(setWorkTaskStatus(db as never, teamA.id, delivery.id, 'terminee'), /prérequis/);
  await assert.rejects(setWorkTaskStatus(db as never, teamA.id, preparation.id, 'terminee'), /sous-tâches/);
  await assert.rejects(setWorkTaskDependencies(db as never, teamA.id, preparation.id, [delivery.id]), /boucle/);

  const foreignTask = await createWorkTask(db as never, teamB.id, { title: 'Privée à Studio B' });
  await assert.rejects(
    createWorkTask(db as never, teamA.id, { title: 'Fuite', dependsOnTaskIds: [foreignTask.id] }),
    /n’existe pas dans cet espace/,
  );
  assert.deepEqual((await listWorkTasks(db as never, teamA.id)).map((task) => task.id).sort(), [preparation.id, subtask.id, delivery.id].sort());

  await setWorkTaskStatus(db as never, teamA.id, subtask.id, 'terminee');
  await setWorkTaskStatus(db as never, teamA.id, preparation.id, 'terminee');
  await setWorkTaskStatus(db as never, teamA.id, delivery.id, 'terminee');
  assert.equal((await listWorkTasks(db as never, teamA.id)).find((task) => task.id === delivery.id)?.dependencies[0]?.status, 'terminee');
});
