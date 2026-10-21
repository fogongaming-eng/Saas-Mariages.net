/**
 * Envois Mariages.net : une réponse validée ne part qu'une fois, même en cas de double clic ou de reprise,
 * et une équipe ne voit ni ne déclenche les envois d'une autre.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '../lib/db/schema';
import { claimSend, finishSend, latestSend, reserveSend, retrySend } from '../lib/mariages/sends';
import { platformLink } from '../lib/leads/parse-email';

async function setup() {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: './lib/db/migrations' });
  const [a] = await db.insert(schema.teams).values({ name: 'A' }).returning();
  const [b] = await db.insert(schema.teams).values({ name: 'B' }).returning();
  const [lead] = await db.insert(schema.leads).values({ teamId: a!.id, coupleName: 'Léa & Tom', sourceUrl: 'https://www.mariages.net/emp-messages/123' }).returning();
  const [draft] = await db.insert(schema.leadMessages).values({ teamId: a!.id, leadId: lead!.id, kind: 'draft', body: 'Bonjour' }).returning();
  return { db, teamA: a!.id, teamB: b!.id, leadId: lead!.id, draftId: draft!.id };
}

test('double clic : une seule réservation, un seul robot', async () => {
  const { db, teamA, leadId, draftId } = await setup();
  const [first, second] = await Promise.all([
    reserveSend(db, { teamId: teamA, leadId, draftId, userId: null }),
    reserveSend(db, { teamId: teamA, leadId, draftId, userId: null }),
  ]);
  assert.equal([first, second].filter((r) => r.created).length, 1);
  const claims = await Promise.all([claimSend(db, teamA, draftId), claimSend(db, teamA, draftId)]);
  assert.deepEqual(claims.sort(), [false, true]);
});

test('après « à terminer », le prestataire peut relancer ; après « envoyé », plus rien ne repart', async () => {
  const { db, teamA, leadId, draftId } = await setup();
  await reserveSend(db, { teamId: teamA, leadId, draftId, userId: null });
  await claimSend(db, teamA, draftId);
  await finishSend(db, teamA, draftId, 'a_terminer', 'connexion_requise');
  assert.equal((await latestSend(db, teamA, leadId))!.reason, 'connexion_requise');
  assert.equal(await retrySend(db, teamA, draftId), true);
  assert.equal(await claimSend(db, teamA, draftId), true);
  await finishSend(db, teamA, draftId, 'envoye');
  assert.equal(await claimSend(db, teamA, draftId), false);
});

test('isolation : l’équipe B ne peut ni lire ni prendre l’envoi de A', async () => {
  const { db, teamA, teamB, leadId, draftId } = await setup();
  await reserveSend(db, { teamId: teamA, leadId, draftId, userId: null });
  assert.equal(await latestSend(db, teamB, leadId), null);
  assert.equal(await claimSend(db, teamB, draftId), false);
});

test('lien de conversation lu dans la notification, jamais une image ou un désabonnement', () => {
  const html = '<img src="https://cdn.mariages.net/logo.png"><a href="https://www.mariages.net/desinscription?x=1">x</a><a href="https://www.mariages.net/emp-AdminMessages.php?id=42&amp;r=1">Répondre</a>';
  assert.equal(platformLink(html), 'https://www.mariages.net/emp-AdminMessages.php?id=42&r=1');
  assert.equal(platformLink('aucun lien ici'), null);
});
