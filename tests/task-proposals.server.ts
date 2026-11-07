import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '@/lib/db/schema';
import { declineTaskProposal, taskProposals } from '@/lib/production/proposals';

// Tâches proposées après la signature d'un devis : seulement les devis signés sans tâche ni refus, dans son espace.
test('devis signé : Aumatly propose de préparer ses tâches, jusqu’à ce qu’elles existent ou qu’on refuse', async (t) => {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  (globalThis as typeof globalThis & { __db?: unknown }).__db = database;
  t.after(async () => { await client.close(); });

  const [teamA, teamB] = await database.insert(schema.teams).values([{ name: 'Traiteur A' }, { name: 'Traiteur B' }]).returning();
  assert.ok(teamA && teamB);
  const [user] = await database.insert(schema.users).values({ email: 'chef@a.fr', passwordHash: 'x', name: 'Chef' }).returning();
  const [lea, nina] = await database.insert(schema.leads).values([
    { teamId: teamA.id, coupleName: 'Léa & Thomas', weddingDate: '2027-06-14', source: 'manuel' },
    { teamId: teamA.id, coupleName: 'Nina & Hugo', source: 'manuel' },
  ]).returning();
  const [leadB] = await database.insert(schema.leads).values({ teamId: teamB.id, coupleName: 'Client B', source: 'manuel' }).returning();
  const quote = (teamId: number, leadId: number, status: schema.QuoteStatus) => ({ teamId, leadId, lines: [], subtotalCents: 100_000, taxCents: 10_000, totalCents: 110_000, validUntil: '2027-01-31', status });
  const [signedLea, draftNina, signedNina] = await database.insert(schema.quotes).values([
    quote(teamA.id, lea!.id, 'SIGNÉ'), quote(teamA.id, nina!.id, 'ENVOYÉ'), quote(teamA.id, nina!.id, 'SIGNÉ'),
  ]).returning();
  await database.insert(schema.quotes).values(quote(teamB.id, leadB!.id, 'SIGNÉ'));

  const ids = async () => (await taskProposals(teamA.id)).map((proposal) => proposal.quoteId).sort((a, b) => a - b);
  assert.deepEqual(await ids(), [signedLea!.id, signedNina!.id].sort((a, b) => a - b), 'seuls les devis signés, jamais un brouillon ni un envoyé');
  const [first] = await taskProposals(teamA.id);
  assert.ok(first && ['Léa & Thomas', 'Nina & Hugo'].includes(first.client));
  assert.equal((await taskProposals(teamB.id)).length, 1, 'chaque espace voit les siens');
  assert.ok(!(await taskProposals(teamB.id)).some((proposal) => proposal.quoteId === signedLea!.id));

  // Une tâche qui cite le devis : il est préparé, la proposition s'arrête.
  await database.insert(schema.workTasks).values({ teamId: teamA.id, title: 'Foie gras mi-cuit', createdById: user!.id, leadId: lea!.id, quoteId: signedLea!.id });
  assert.deepEqual(await ids(), [signedNina!.id]);

  // « Non merci » : pas chez un autre espace, puis pour de bon dans le sien.
  assert.equal(await declineTaskProposal(teamB.id, signedNina!.id), false);
  assert.deepEqual(await ids(), [signedNina!.id]);
  assert.equal(await declineTaskProposal(teamA.id, signedNina!.id), true);
  assert.deepEqual(await ids(), []);
  assert.ok(draftNina, 'le devis envoyé reste intact');
});
