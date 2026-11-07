import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { eq } from 'drizzle-orm';
import * as schema from '@/lib/db/schema';
import { answerQuestion } from '@/lib/support/assistant';
import {
  SupportError, adminListTickets, adminReply, adminSetStatus, adminTicketDetail, closeAsUser, createTicket, listTickets, replyAsUser, ticketDetail,
} from '@/lib/support/service';

// Assistance : la base est réelle (PGlite). Les demandes d'un espace restent les siennes ; l'équipe Aumatly les traite.
test('assistance : demandes, états, réponses de l’équipe, assistant qui s’appuie sur les articles', async (t) => {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  (globalThis as typeof globalThis & { __db?: unknown }).__db = database;
  t.after(async () => { await client.close(); });

  const [teamA, teamB] = await database.insert(schema.teams).values([{ name: 'Studio A' }, { name: 'Studio B' }]).returning();
  const [userA, userB] = await database.insert(schema.users).values([{ email: 'a@a.fr', passwordHash: 'x' }, { email: 'b@b.fr', passwordHash: 'x' }]).returning();
  assert.ok(teamA && teamB && userA && userB);
  const actorA = { teamId: teamA.id, userId: userA.id };

  let ticketId = 0;
  await t.test('une demande : titre, message, et la réponse de l’assistant gardée avant', async () => {
    await assert.rejects(createTicket(actorA, { subject: 'a', message: 'trop court' }), SupportError);
    const ticket = await createTicket(actorA, { subject: 'QR code refusé', message: 'Le téléphone dit que le code a déjà servi.', topic: 'equipe', page: '/dashboard/equipe', assistant: 'Le QR code sert une seule fois.' });
    ticketId = ticket.id;
    assert.equal(ticket.status, 'nouveau');
    const detail = await ticketDetail(teamA.id, ticket.id);
    assert.deepEqual(detail?.messages.map((message) => message.author), ['assistant', 'utilisateur']);
    assert.equal(detail?.ticket.page, '/dashboard/equipe');
    assert.equal(await ticketDetail(teamB.id, ticket.id), null, 'un autre espace ne la voit pas');
    assert.deepEqual(await listTickets(teamB.id), []);
    await assert.rejects(replyAsUser({ teamId: teamB.id, userId: userB.id }, ticket.id, 'Je réponds à sa place'), /n’existe pas/);
    await assert.rejects(closeAsUser(teamB.id, ticket.id), SupportError);
  });

  await t.test('l’équipe répond : la demande attend le prestataire ; il répond, elle repart chez l’équipe', async () => {
    await adminReply(ticketId, 'Générez un nouveau QR code depuis Paramètres › Profils.');
    let detail = await ticketDetail(teamA.id, ticketId);
    assert.equal(detail?.ticket.status, 'attente_utilisateur');
    assert.equal(detail?.messages.at(-1)?.author, 'support');
    await replyAsUser(actorA, ticketId, 'Merci, ça marche.');
    detail = await ticketDetail(teamA.id, ticketId);
    assert.equal(detail?.ticket.status, 'en_attente');
    await closeAsUser(teamA.id, ticketId);
    assert.equal((await ticketDetail(teamA.id, ticketId))?.ticket.status, 'resolu');
    await replyAsUser(actorA, ticketId, 'Finalement, encore une question.');
    assert.equal((await ticketDetail(teamA.id, ticketId))?.ticket.status, 'en_attente', 'un message rouvre une demande résolue');
    await assert.rejects(adminSetStatus(ticketId, 'invente' as never), /État inconnu/);
    await assert.rejects(adminReply(999_999, 'Réponse'), /introuvable/);
  });

  await t.test('espace fondateur : toutes les demandes, à traiter d’abord', async () => {
    const other = await createTicket({ teamId: teamB.id, userId: userB.id }, { subject: 'Facture', message: 'Où trouver ma facture du mois ?', topic: 'compte' });
    await adminSetStatus(ticketId, 'resolu');
    const rows = await adminListTickets();
    assert.deepEqual(rows.map((row) => row.ticket.id), [other.id, ticketId], 'les nouvelles avant les résolues');
    assert.equal(rows[0]?.team, 'Studio B');
    assert.equal((await adminTicketDetail(other.id))?.email, 'b@b.fr');
  });

  await t.test('dix demandes ouvertes au plus par espace', async () => {
    for (let index = 0; index < 10; index++) await createTicket(actorA, { subject: `Question ${index}`, message: 'Une question assez longue.' });
    await assert.rejects(createTicket(actorA, { subject: 'Une de trop', message: 'Une question assez longue.' }), /10 demandes en cours/);
    const [{ total }] = await database.select({ total: schema.supportTickets.id }).from(schema.supportTickets).where(eq(schema.supportTickets.subject, 'Une de trop')).then((rows) => [{ total: rows.length }]);
    assert.equal(total, 0);
  });

  await t.test('assistant : les articles d’abord ; sans IA, ils suffisent ; avec l’IA, seuls les articles fournis sont cités', async () => {
    const offline = await answerQuestion(teamA.id, 'Comment connecter un téléphone à un profil ?');
    assert.equal(offline.answer, null);
    assert.equal(offline.articles[0]?.slug, 'qr-code-appareil');
    assert.equal(offline.resolved, true);
    const unknown = await answerQuestion(teamA.id, 'xyzzy plugh');
    assert.deepEqual(unknown.articles, []);
    assert.equal(unknown.resolved, false, 'rien dans l’aide : l’équipe prend le relais');
    let seen = '';
    const online = await answerQuestion(teamA.id, 'Comment connecter un téléphone à un profil ?', {
      generate: async (_question, articles) => {
        seen = articles;
        return { ok: true, answer: { answer: 'Ouvrez Paramètres › Profils puis « Connecter un appareil ».', slugs: ['qr-code-appareil', 'article-invente'], resolved: true } };
      },
    });
    assert.match(seen, /\[qr-code-appareil\]/);
    assert.equal(online.answer, 'Ouvrez Paramètres › Profils puis « Connecter un appareil ».');
    assert.deepEqual(online.articles.map((article) => article.slug), ['qr-code-appareil'], 'un article inventé n’est jamais cité');
    const runs = await database.select().from(schema.agentRuns).where(eq(schema.agentRuns.teamId, teamA.id));
    assert.ok(runs.some((run) => run.trigger === 'aide.question'), 'l’appel à l’IA est tracé');
    const failed = await answerQuestion(teamA.id, 'relances automatiques', { generate: async () => ({ ok: false, reason: 'unavailable' }) });
    assert.equal(failed.answer, null);
    assert.match(failed.note ?? '', /ne répond pas/);
    assert.ok(failed.articles.length > 0);
  });
});
