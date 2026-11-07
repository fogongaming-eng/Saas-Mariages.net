import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '@/lib/db/schema';
import {
  ProductionError, addTaskFeedback, createTask, createTasks, eventsFor, listTasks, markEventsRead, rescheduleTask,
  setMemberJob, setTaskDone, setTaskDuration, taskDetail, teamMembersOf, unreadCount, type Actor,
} from '@/lib/production/service';
import { proposeProduction } from '@/lib/production/recipes';
import { parisInstant, parisParts } from '@/lib/production/time';

const inDays = (days: number) => parisParts(new Date(Date.now() + days * 86_400_000)).day;

// Une équipe de traiteur : la coordination envoie les recettes d'un mariage, le cuisinier donne ses temps, réorganise,
// valide et fait ses retours ; chacun voit arriver ce que fait l'autre. Une autre équipe ne voit rien de tout cela.
test('tâches de production partagées : envoi, temps du cuisinier, planning, retours, en direct pour chacun', async (t) => {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  (globalThis as typeof globalThis & { __db?: unknown }).__db = database;
  t.after(() => client.close());

  const [teamA, teamB] = await database.insert(schema.teams).values([{ name: 'Traiteur Saveurs' }, { name: 'Autre traiteur' }]).returning();
  const [coord, cook, waiter, outsider] = await database.insert(schema.users).values([
    { name: 'Inès Coordination', email: 'ines@saveurs.fr' }, { name: 'Léo Cuisine', email: 'leo@saveurs.fr' },
    { name: 'Sam Service', email: 'sam@saveurs.fr' }, { name: 'Zoé Ailleurs', email: 'zoe@autre.fr' },
  ]).returning();
  await database.insert(schema.teamMembers).values([
    { teamId: teamA!.id, userId: coord!.id, role: 'owner' }, { teamId: teamA!.id, userId: cook!.id, role: 'member' },
    { teamId: teamA!.id, userId: waiter!.id, role: 'member' }, { teamId: teamB!.id, userId: outsider!.id, role: 'owner' },
  ]);
  const ines: Actor = { teamId: teamA!.id, userId: coord!.id, isOwner: true };
  const leo: Actor = { teamId: teamA!.id, userId: cook!.id, isOwner: false };
  const sam: Actor = { teamId: teamA!.id, userId: waiter!.id, isOwner: false };
  const zoe: Actor = { teamId: teamB!.id, userId: outsider!.id, isOwner: true };

  const wedding = inDays(20);
  const [lead] = await database.insert(schema.leads).values({ teamId: teamA!.id, coupleName: 'Léa & Thomas', weddingDate: wedding, guests: 120, location: 'Domaine des Tilleuls', email: 'lea@exemple.fr', status: 'gagne' }).returning();
  const [menu, cake, staff] = await database.insert(schema.priceItems).values([
    { teamId: teamA!.id, name: 'Menu Prestige', description: 'Entrée : foie gras mi-cuit. Plat : suprême de volaille aux morilles. 85 € par personne.', priceCents: 8500, unit: 'personne' },
    { teamId: teamA!.id, name: 'Pièce montée', description: 'Choux caramélisés', priceCents: 450, unit: 'part' },
    { teamId: teamA!.id, name: 'Service en salle', description: null, priceCents: 3000, unit: 'heure' },
  ]).returning();
  const lines = [
    { priceItemId: menu!.id, name: 'Menu Prestige', unit: 'personne', quantity: 120, unitPriceCents: 8500, vatRate: 10 },
    { priceItemId: cake!.id, name: 'Pièce montée', unit: 'part', quantity: 120, unitPriceCents: 450, vatRate: 10 },
    { priceItemId: staff!.id, name: 'Service en salle', unit: 'heure', quantity: 8, unitPriceCents: 3000, vatRate: 20 },
  ];
  const [quote] = await database.insert(schema.quotes).values({ teamId: teamA!.id, leadId: lead!.id, lines, subtotalCents: 1_098_000, taxCents: 110_000, totalCents: 1_208_000, validUntil: inDays(30), status: 'SIGNÉ' }).returning();

  await t.test('l’IA établit la liste à partir du devis ; ce qui ne vient pas du devis, et les prix, sont retirés', async () => {
    let seen = '';
    const proposal = await proposeProduction(teamA!.id, quote!.id, 'essai-1', {
      generate: async (sources) => {
        seen = sources;
        return { ok: true, plan: { tasks: [
          { title: 'Foie gras mi-cuit', detail: '120 parts', line: 'Menu Prestige' },
          { title: 'Suprême de volaille aux morilles', detail: '120 parts, 85 € par personne', line: 'Menu Prestige' },
          { title: 'Pièce montée de 120 choux', detail: null, line: 'Pièce montée' },
          { title: 'Saumon fumé', detail: null, line: 'Buffet de la mer' },
        ] } };
      },
    });
    assert.ok(proposal.ok);
    assert.equal(proposal.source, 'ia');
    assert.match(seen, /Menu Prestige — 120 personne\n  Au catalogue : Entrée : foie gras mi-cuit\. Plat : suprême de volaille aux morilles\. par personne\./);
    assert.doesNotMatch(seen, /85 €/, 'aucun prix donné à l’IA');
    assert.deepEqual(proposal.tasks.map((task) => task.title), ['Foie gras mi-cuit', 'Suprême de volaille aux morilles', 'Pièce montée de 120 choux']);
    assert.equal(proposal.tasks[1]!.detail, '120 parts, par personne');
    assert.equal(proposal.checks.length, 2);
    const offline = await proposeProduction(teamA!.id, quote!.id, 'essai-2', { generate: async () => ({ ok: false, reason: 'unavailable' }) });
    assert.ok(offline.ok);
    assert.equal(offline.source, 'devis');
    assert.deepEqual(offline.tasks.map((task) => task.title), ['Menu Prestige', 'Pièce montée', 'Service en salle']);
    assert.match(offline.checks[0]!, /l’IA ne répond pas/);
    assert.deepEqual(await proposeProduction(teamB!.id, quote!.id, 'essai-3'), { ok: false, error: 'Ce devis n’existe pas dans votre espace.' });
  });

  let foieGras = 0;
  let volaille = 0;
  await t.test('la coordination envoie : une seule indication au cuisinier, échéance le jour du mariage', async () => {
    await setMemberJob(ines, cook!.id, 'Cuisinier');
    assert.equal((await teamMembersOf(teamA!.id)).find((member) => member.userId === cook!.id)?.job, 'Cuisinier');
    await assert.rejects(setMemberJob(leo, cook!.id, 'Chef'), ProductionError);
    const created = await createTasks(ines, { leadId: lead!.id, quoteId: quote!.id, tasks: [
      { title: 'Foie gras mi-cuit', description: '120 parts', assigneeId: cook!.id },
      { title: 'Suprême de volaille', description: '120 parts', assigneeId: cook!.id },
    ] });
    [foieGras, volaille] = created.map((task) => task.id) as [number, number];
    assert.equal(created[0]!.deadlineAt!.toISOString(), parisInstant(wedding, 12 * 60).toISOString());
    const inbox = await eventsFor(teamA!.id, cook!.id);
    assert.equal(inbox.length, 1);
    assert.equal(inbox[0]!.title, '2 nouvelles tâches pour Léa & Thomas');
    assert.match(inbox[0]!.body!, /Inès Coordination : Foie gras mi-cuit, Suprême de volaille\. Indiquez le temps nécessaire/);
    assert.equal(await unreadCount(teamA!.id, coord!.id), 0, 'rien pour soi-même');
    await assert.rejects(createTasks(ines, { tasks: [{ title: 'X', assigneeId: outsider!.id }] }), /ne fait pas partie de l’équipe/);
  });

  await t.test('le cuisinier donne ses temps : chaque tâche se place avant l’échéance, sans chevauchement', async () => {
    const first = await setTaskDuration(leo, foieGras, 150);
    const second = await setTaskDuration(leo, volaille, 90);
    const deadline = parisInstant(wedding, 12 * 60);
    assert.equal(first.placement.late, false);
    assert.ok(first.placement.end <= deadline);
    assert.ok(second.placement.end <= first.placement.start, 'la seconde avant la première : pas de chevauchement');
    const news = await eventsFor(teamA!.id, coord!.id);
    assert.deepEqual(news.map((event) => event.kind), ['tache_planifiee', 'tache_planifiee']);
    assert.match(news[1]!.body!, /^Léo Cuisine prévoit 2 h 30, /);
    await assert.rejects(setTaskDuration(sam, foieGras, 60), /Seuls la personne qui réalise la tâche/);
    await assert.rejects(setTaskDuration(zoe, foieGras, 60), /n’existe pas dans votre espace/);
  });

  await t.test('réorganisation par le cuisinier : la coordination le voit, le chevauchement est signalé', async () => {
    const foie = (await listTasks(teamA!.id, { assigneeId: cook!.id })).find((task) => task.id === foieGras)!;
    const placement = await rescheduleTask(leo, volaille, new Date(foie.scheduledStart!));
    assert.equal(placement.conflicts.length, 1, 'au même moment que le foie gras');
    const [moved] = await eventsFor(teamA!.id, coord!.id, { limit: 1 });
    assert.equal(moved!.kind, 'tache_deplacee');
    assert.match(moved!.body!, /1 autre tâche au même moment/);
  });

  await t.test('retours et fiche : client, devis, échanges', async () => {
    await addTaskFeedback(leo, foieGras, 'Le devis dit 120 parts mais le couple annonce 110 invités : je pars sur 110 ?');
    const [notice] = await eventsFor(teamA!.id, coord!.id, { limit: 1 });
    assert.equal(notice!.kind, 'retour');
    assert.match(notice!.body!, /^Léo Cuisine : Le devis dit 120 parts/);
    await addTaskFeedback(ines, foieGras, 'Oui, 110.');
    const [reply] = await eventsFor(teamA!.id, cook!.id, { limit: 1 });
    assert.equal(reply!.title, 'Retour sur Foie gras mi-cuit');
    const detail = await taskDetail(teamA!.id, foieGras);
    assert.deepEqual(detail.feedback.map((row) => row.author), ['Léo Cuisine', 'Inès Coordination']);
    assert.equal(detail.client?.coupleName, 'Léa & Thomas');
    assert.equal(detail.client?.location, 'Domaine des Tilleuls');
    assert.equal(detail.quote?.status, 'SIGNÉ');
    assert.equal(detail.quote?.lines.length, 3);
    assert.equal(detail.task.feedbackCount, 2);
    await assert.rejects(taskDetail(teamB!.id, foieGras), ProductionError);
  });

  await t.test('terminée : sort de la liste du cuisinier, la coordination est prévenue ; lu, le compteur retombe', async () => {
    await setTaskDone(leo, foieGras, true);
    assert.deepEqual((await listTasks(teamA!.id, { assigneeId: cook!.id })).map((task) => task.title), ['Suprême de volaille']);
    assert.equal((await eventsFor(teamA!.id, coord!.id, { limit: 1 }))[0]!.kind, 'tache_terminee');
    assert.ok(await unreadCount(teamA!.id, coord!.id) > 0);
    const last = (await eventsFor(teamA!.id, coord!.id, { limit: 1 }))[0]!.id;
    assert.deepEqual(await eventsFor(teamA!.id, coord!.id, { afterId: last }), []);
    await markEventsRead(teamA!.id, coord!.id);
    assert.equal(await unreadCount(teamA!.id, coord!.id), 0);
    assert.deepEqual(await eventsFor(teamB!.id, outsider!.id), [], 'l’autre équipe n’a rien reçu');
  });

  await t.test('trop tard pour l’échéance : les deux sont prévenus', async () => {
    const { task } = await createTask(ines, { title: 'Macarons', assigneeId: cook!.id, deadlineAt: new Date(Date.now() + 60 * 60_000) });
    const { placement } = await setTaskDuration(leo, task.id, 20 * 60);
    assert.equal(placement.late, true);
    assert.equal((await eventsFor(teamA!.id, coord!.id, { limit: 1 }))[0]!.kind, 'retard');
    assert.equal((await eventsFor(teamA!.id, cook!.id, { limit: 1 }))[0]!.kind, 'tache_recue', 'le cuisinier le voit sur sa page, sans s’envoyer d’indication');
    assert.equal((await listTasks(teamA!.id)).find((row) => row.id === task.id)?.late, true);
  });
});
