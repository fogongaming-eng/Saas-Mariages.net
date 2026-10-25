/**
 * Bouton « Actualiser » du tri Gmail : quelles boîtes relancer, sur une vraie base (PGlite).
 * Seules les boîtes de l'équipe, pas plus d'un passage demandé toutes les 30 secondes par boîte,
 * jamais une boîte « à reconnecter ».
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '../lib/db/schema';
import { buildGoogleConfig } from '../lib/google/destination';
import { planMailboxRefresh } from '../lib/mailbox/refresh';

const SECRET = 'secret-de-test-assez-long-pour-hkdf';
const NOW = new Date('2026-10-25T18:00:00Z');

async function setup() {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: './lib/db/migrations' });
  const [a, b] = await db.insert(schema.teams).values([{ name: 'Studio A' }, { name: 'Studio B' }]).returning();
  const gmail = (email: string) => buildGoogleConfig({ email, refreshToken: 'durable', services: ['gmail'] }, SECRET);
  const [boxA1, boxA2, boxB] = await db.insert(schema.destinations).values([
    { teamId: a!.id, kind: 'google', label: 'Google A1', config: gmail('a1@gmail.com') },
    { teamId: a!.id, kind: 'google', label: 'Google A2', config: gmail('a2@gmail.com') },
    { teamId: b!.id, kind: 'google', label: 'Google B', config: gmail('b@gmail.com') },
  ]).returning();
  const [agendaOnly] = await db.insert(schema.destinations).values({
    teamId: a!.id, kind: 'google', label: 'Agenda', config: buildGoogleConfig({ email: 'agenda@gmail.com', refreshToken: 'r', services: ['calendar'] }, SECRET),
  }).returning();
  return { db, teamA: a!.id, teamB: b!.id, boxA1: boxA1!.id, boxA2: boxA2!.id, boxB: boxB!.id, agendaOnly: agendaOnly!.id };
}

test('relance toutes les boîtes Gmail de l’équipe, et seulement elles', async () => {
  const { db, teamA, boxA1, boxA2 } = await setup();
  const plan = await planMailboxRefresh(db, teamA, { now: () => NOW, requested: new Map() });
  assert.deepEqual(plan.map((p) => [p.destinationId, p.result]).sort(), [[boxA1, 'lance'], [boxA2, 'lance']]);
  assert.deepEqual(plan.map((p) => p.email).sort(), ['a1@gmail.com', 'a2@gmail.com']);
});

test('un passage récent (moins de 30 s) n’est pas relancé, et le délai est indiqué', async () => {
  const { db, teamA, boxA1, boxA2 } = await setup();
  await db.insert(schema.mailboxSyncs).values({
    teamId: teamA, destinationId: boxA1, email: 'a1@gmail.com', status: 'operationnelle', lastSyncAt: new Date(NOW.getTime() - 12_000),
  });
  await db.insert(schema.mailboxSyncs).values({
    teamId: teamA, destinationId: boxA2, email: 'a2@gmail.com', status: 'operationnelle', lastSyncAt: new Date(NOW.getTime() - 5 * 60_000),
  });
  const plan = await planMailboxRefresh(db, teamA, { now: () => NOW, requested: new Map() });
  const first = plan.find((p) => p.destinationId === boxA1)!;
  assert.equal(first.result, 'recent');
  assert.equal(first.secondsAgo, 12);
  assert.equal(plan.find((p) => p.destinationId === boxA2)!.result, 'lance');
});

test('deux clics rapprochés ne relancent pas deux fois la même boîte', async () => {
  const { db, teamA } = await setup();
  const requested = new Map<number, number>();
  const first = await planMailboxRefresh(db, teamA, { now: () => NOW, requested });
  assert.ok(first.every((p) => p.result === 'lance'));
  const second = await planMailboxRefresh(db, teamA, { now: () => new Date(NOW.getTime() + 8_000), requested });
  assert.ok(second.every((p) => p.result === 'recent' && p.secondsAgo === 8));
  const later = await planMailboxRefresh(db, teamA, { now: () => new Date(NOW.getTime() + 31_000), requested });
  assert.ok(later.every((p) => p.result === 'lance'));
});

test('une boîte « à reconnecter » est sautée avec la bonne raison', async () => {
  const { db, teamA, boxA1 } = await setup();
  await db.insert(schema.mailboxSyncs).values({
    teamId: teamA, destinationId: boxA1, email: 'a1@gmail.com', status: 'a_reconnecter', lastSyncAt: new Date(NOW.getTime() - 3_600_000),
  });
  const plan = await planMailboxRefresh(db, teamA, { now: () => NOW, requested: new Map() });
  assert.equal(plan.find((p) => p.destinationId === boxA1)!.result, 'a_reconnecter');
});

test('isolation : l’autre équipe ne voit et ne relance que sa boîte', async () => {
  const { db, teamB, boxB } = await setup();
  const plan = await planMailboxRefresh(db, teamB, { now: () => NOW, requested: new Map() });
  assert.deepEqual(plan.map((p) => p.destinationId), [boxB]);
});

test('message après le clic : lancé, déjà à jour, à reconnecter, aucune boîte', async () => {
  const { refreshMessage } = await import('../lib/mailbox/refresh');
  assert.equal(refreshMessage([]).tone, 'warning');
  assert.match(refreshMessage([{ destinationId: 1, email: 'a@gmail.com', result: 'lance' }]).text, /^Actualisation lancée\./);
  assert.match(refreshMessage([
    { destinationId: 1, email: 'a@gmail.com', result: 'lance' },
    { destinationId: 2, email: 'b@gmail.com', result: 'a_reconnecter' },
  ]).text, /1 boîte à reconnecter/);
  assert.equal(refreshMessage([{ destinationId: 1, email: 'a@gmail.com', result: 'recent', secondsAgo: 12 }]).text, 'Déjà à jour (dernier passage il y a 12 s).');
  assert.match(refreshMessage([{ destinationId: 1, email: 'a@gmail.com', result: 'a_reconnecter' }]).text, /reconnectez Google/);
});
