import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { eq } from 'drizzle-orm';
import * as schema from '@/lib/db/schema';
import {
  ProductionError, createTask, deleteTask, eventsFor, listTasks, restoreTask, scheduledBetween, setTaskDone, updateTask, type Actor,
} from '@/lib/production/service';

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000);

// La coordination corrige une tâche (titre, échéance, durée), la supprime puis se ravise (« Annuler ») ; le cuisinier
// qui la réalise ne peut pas la supprimer ; une autre équipe ne peut rien sur elle.
test('tâches : modifier, supprimer avec « Annuler », isolation entre espaces', async (t) => {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  (globalThis as typeof globalThis & { __db?: unknown }).__db = database;
  t.after(() => client.close());

  const [teamA, teamB] = await database.insert(schema.teams).values([{ name: 'Traiteur Saveurs' }, { name: 'Autre traiteur' }]).returning();
  const [coord, cook, outsider] = await database.insert(schema.users).values([
    { name: 'Inès Coordination', email: 'ines@saveurs.fr' }, { name: 'Léo Cuisine', email: 'leo@saveurs.fr' }, { name: 'Zoé Ailleurs', email: 'zoe@autre.fr' },
  ]).returning();
  await database.insert(schema.teamMembers).values([
    { teamId: teamA!.id, userId: coord!.id, role: 'owner' }, { teamId: teamA!.id, userId: cook!.id, role: 'member' },
    { teamId: teamB!.id, userId: outsider!.id, role: 'owner' },
  ]);
  const ines: Actor = { teamId: teamA!.id, userId: coord!.id, isOwner: true };
  const leo: Actor = { teamId: teamA!.id, userId: cook!.id, isOwner: false };
  const zoe: Actor = { teamId: teamB!.id, userId: outsider!.id, isOwner: true };

  const { task } = await createTask(ines, { title: 'Foie gras mi-cuit', assigneeId: cook!.id, deadlineAt: inDays(10), durationMinutes: 120 });
  const row = async () => (await database.select().from(schema.workTasks).where(eq(schema.workTasks.id, task.id)))[0]!;

  await t.test('modifier : titre, description, échéance et durée ; le créneau se recalcule ; la personne qui réalise est prévenue', async () => {
    await updateTask(ines, task.id, { title: 'Foie gras mi-cuit (120 parts)', description: 'Torchon, poivre de Timut.', deadlineAt: inDays(5), durationMinutes: 180 });
    const current = await row();
    assert.equal(current.title, 'Foie gras mi-cuit (120 parts)');
    assert.equal(current.description, 'Torchon, poivre de Timut.');
    assert.equal(current.durationMinutes, 180);
    assert.ok(current.scheduledStart && current.scheduledEnd && current.deadlineAt, 'replacée sur le planning');
    assert.ok(current.scheduledEnd <= current.deadlineAt, 'avant la nouvelle échéance');
    assert.equal(current.scheduledEnd.getTime() - current.scheduledStart.getTime(), 180 * 60_000);
    const events = await eventsFor(teamA!.id, cook!.id);
    assert.ok(events.some((event) => event.kind === 'tache_modifiee' && event.taskId === task.id), 'indication « Modifiée » chez le cuisinier');
  });

  await t.test('modifier : titre vide refusé ; changer la personne est réservé au créateur ou au propriétaire', async () => {
    await assert.rejects(updateTask(ines, task.id, { title: '   ' }), ProductionError);
    await assert.rejects(updateTask(leo, task.id, { assigneeId: coord!.id }), /envoyé la tâche/);
  });

  await t.test('tâche terminée : seuls le titre et la description changent', async () => {
    await setTaskDone(leo, task.id, true);
    await assert.rejects(updateTask(leo, task.id, { durationMinutes: 60 }), /Rouvrez la tâche/);
    await updateTask(leo, task.id, { description: 'Fait au torchon.' });
    assert.equal((await row()).description, 'Fait au torchon.');
    await setTaskDone(leo, task.id, false);
  });

  await t.test('supprimer : réservé au créateur ou au propriétaire ; disparaît partout ; « Annuler » la rétablit et retire la trace', async () => {
    await assert.rejects(deleteTask(leo, task.id), /créé la tâche/);
    await deleteTask(ines, task.id);
    assert.equal((await listTasks(teamA!.id)).some((entry) => entry.id === task.id), false, 'absente de la liste');
    assert.equal((await scheduledBetween(teamA!.id, new Date(0), inDays(400))).some((entry) => entry.id === task.id), false, 'absente du planning');
    assert.ok((await eventsFor(teamA!.id, cook!.id)).some((event) => event.kind === 'tache_supprimee' && event.taskId === task.id), 'trace dans le fil');
    await assert.rejects(updateTask(ines, task.id, { title: 'Autre titre' }), ProductionError);
    await assert.rejects(deleteTask(ines, task.id), ProductionError);
    await restoreTask(ines, task.id);
    assert.equal((await listTasks(teamA!.id)).some((entry) => entry.id === task.id), true, 'revenue');
    assert.equal((await eventsFor(teamA!.id, cook!.id)).some((event) => event.kind === 'tache_supprimee' && event.taskId === task.id), false, 'indication retirée');
    await assert.rejects(restoreTask(ines, task.id), ProductionError);
  });

  await t.test('isolation : un autre espace ne modifie, ne supprime ni ne rétablit rien', async () => {
    await assert.rejects(updateTask(zoe, task.id, { title: 'Piraté' }), ProductionError);
    await assert.rejects(deleteTask(zoe, task.id), ProductionError);
    await assert.rejects(restoreTask(zoe, task.id), ProductionError);
    const current = await row();
    assert.equal(current.deletedAt, null);
    assert.notEqual(current.title, 'Piraté');
  });
});
