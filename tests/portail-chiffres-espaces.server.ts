/**
 * Chiffres de chaque espace métier (mission du 12 déc. 2026, phase 4) : demandes (reçues, délai de première réponse,
 * en attente, à relancer), devis (envoyés et montants proposés, acceptés, refusés, taux de conversion, montant en jeu),
 * clients (nouveaux, prospects, clients actifs), tâches (à faire, en cours, en retard, terminées). Fenêtre de 30 jours
 * et les 30 jours d'avant pour comparer. Base réelle (PGlite) ; jamais une ligne d'un autre espace.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '@/lib/db/schema';
import { chiffresEspace, chiffresEspaceSchema } from '@/lib/portail/chiffres-espaces';

const MAINTENANT = new Date('2026-12-12T12:00:00Z');
const ilYa = (jours: number, heures = 0) => new Date(MAINTENANT.getTime() - jours * 86_400_000 - heures * 3_600_000);

test('chiffres des espaces : demandes, devis, clients, tâches ; fenêtres ; isolation', async (t) => {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  (globalThis as typeof globalThis & { __db?: unknown }).__db = database;
  t.after(async () => { await client.close(); });

  const [teamA, teamB] = await database.insert(schema.teams).values([{ name: 'Traiteur A' }, { name: 'Studio B' }]).returning();
  const [camille, leo] = await database.insert(schema.users).values([
    { email: 'camille@a.fr', name: 'Camille', passwordHash: 'x' },
    { email: 'leo@a.fr', name: 'Léo', passwordHash: 'x' },
  ]).returning();
  assert.ok(teamA && teamB && camille && leo);

  // Équipe A : 3 demandes reçues ces 30 jours (dont une répondue en 2 h, une en 6 h), 1 les 30 jours d'avant (répondue
  // en 1 h), 1 plus ancienne ; une signée et une perdue récemment, avec devis ; une signée sans devis.
  const [nouvelle, relancer, signee, perdue, ancienne, signeeSansDevis] = await database.insert(schema.leads).values([
    { teamId: teamA.id, coupleName: 'Nina & Hugo', status: 'nouveau', createdAt: ilYa(1), updatedAt: ilYa(1) },
    { teamId: teamA.id, coupleName: 'Léa & Thomas', status: 'devis', createdAt: ilYa(5), firstResponseAt: ilYa(5, -2), nextFollowUpAt: ilYa(0, 3), updatedAt: ilYa(2) },
    { teamId: teamA.id, coupleName: 'Emma & Julien', status: 'gagne', signedAmount: 4000, weddingDate: '2027-06-14', createdAt: ilYa(10), firstResponseAt: ilYa(10, -6), updatedAt: ilYa(3) },
    { teamId: teamA.id, coupleName: 'Zoé & Paul', status: 'perdu', createdAt: ilYa(40), firstResponseAt: ilYa(40, -1), updatedAt: ilYa(4) },
    { teamId: teamA.id, coupleName: 'Anna & Marc', status: 'gagne', weddingDate: '2026-06-01', createdAt: ilYa(200), updatedAt: ilYa(150) },
    { teamId: teamA.id, coupleName: 'Inès & Yanis', status: 'gagne', createdAt: ilYa(70), updatedAt: ilYa(6) },
  ]).returning();
  assert.ok(nouvelle && relancer && signee && perdue && ancienne && signeeSansDevis);
  await database.insert(schema.quotes).values([
    { teamId: teamA.id, leadId: relancer.id, lines: [], subtotalCents: 0, taxCents: 0, totalCents: 250000, validUntil: '2027-01-31', status: 'ENVOYÉ', createdAt: ilYa(3) },
    { teamId: teamA.id, leadId: relancer.id, lines: [], subtotalCents: 0, taxCents: 0, totalCents: 280000, validUntil: '2027-01-31', status: 'VU', createdAt: ilYa(2) },
    { teamId: teamA.id, leadId: signee.id, lines: [], subtotalCents: 0, taxCents: 0, totalCents: 400000, validUntil: '2027-01-31', status: 'SIGNÉ', createdAt: ilYa(8) },
    { teamId: teamA.id, leadId: perdue.id, lines: [], subtotalCents: 0, taxCents: 0, totalCents: 150000, validUntil: '2027-01-31', status: 'ENVOYÉ', createdAt: ilYa(35) },
    { teamId: teamA.id, leadId: nouvelle.id, lines: [], subtotalCents: 0, taxCents: 0, totalCents: 90000, validUntil: '2027-01-31', status: 'BROUILLON', createdAt: ilYa(1) },
  ]);
  await database.insert(schema.workTasks).values([
    { teamId: teamA.id, title: 'Menu', status: 'a_faire', assigneeId: camille.id, createdById: camille.id },
    { teamId: teamA.id, title: 'Dressage', status: 'en_cours', assigneeId: leo.id, createdById: camille.id },
    { teamId: teamA.id, title: 'Achats', status: 'a_faire', assigneeId: leo.id, createdById: leo.id, deadlineAt: ilYa(1) },
    // Échéance dans un jour, mais placée au planning pour finir dans trois : en retard aussi.
    { teamId: teamA.id, title: 'Planning', status: 'a_faire', assigneeId: leo.id, createdById: leo.id, deadlineAt: ilYa(-1), scheduledStart: ilYa(-2), scheduledEnd: ilYa(-3) },
    { teamId: teamA.id, title: 'Livraison', status: 'terminee', assigneeId: leo.id, createdById: leo.id, doneAt: ilYa(2) },
    { teamId: teamA.id, title: 'Ancienne', status: 'terminee', assigneeId: leo.id, createdById: leo.id, doneAt: ilYa(45) },
    { teamId: teamA.id, title: 'Supprimée', status: 'a_faire', assigneeId: camille.id, createdById: camille.id, deletedAt: ilYa(1) },
  ]);
  // Équipe B : de quoi fausser chaque chiffre s'il fuyait.
  const [autre] = await database.insert(schema.leads).values({ teamId: teamB.id, coupleName: 'Autre', status: 'nouveau', createdAt: ilYa(1), updatedAt: ilYa(1) }).returning();
  await database.insert(schema.quotes).values({ teamId: teamB.id, leadId: autre!.id, lines: [], subtotalCents: 0, taxCents: 0, totalCents: 999900, validUntil: '2027-01-31', status: 'ENVOYÉ', createdAt: ilYa(1) });
  await database.insert(schema.workTasks).values({ teamId: teamB.id, title: 'B', status: 'a_faire' });

  const lire = (espace: string, extra: Record<string, string> = {}, team = teamA, user = camille, role = 'owner') =>
    chiffresEspace({ team, user, role }, chiffresEspaceSchema.parse({ espace, ...extra }), MAINTENANT);

  await t.test('demandes : reçues, délai moyen, en attente, à relancer, comparées aux 30 jours d’avant', async () => {
    const r = await lire('demandes');
    assert.deepEqual(r.chiffres, { recues: 3, delaiMoyenHeures: 4, enAttente: 1, aRelancer: 1 });
    assert.deepEqual(r.avant, { recues: 1, delaiMoyenHeures: 1 });
    assert.equal(r.jours, 30);
  });

  await t.test('devis : envoyés et montant proposé, acceptés, refusés, conversion, montant en jeu', async () => {
    const r = await lire('devis');
    // Envoyés sur 30 jours : les deux de Léa et celui d'Emma (le brouillon ne compte pas, celui de Zoé est plus ancien).
    assert.deepEqual(r.chiffres, { envoyes: 3, montantProposeCentimes: 930000, acceptes: 1, refuses: 1, tauxConversion: 50, enJeuCentimes: 280000 });
    assert.deepEqual(r.avant, { envoyes: 1, montantProposeCentimes: 150000 });
  });

  await t.test('clients : nouveaux, prospects, clients actifs (mariage à venir ou sans date)', async () => {
    const r = await lire('clients');
    assert.deepEqual(r.chiffres, { nouveaux: 3, prospects: 2, actifs: 2, total: 6 });
    assert.deepEqual(r.avant, { nouveaux: 1 });
  });

  await t.test('tâches : à faire, en cours, en retard, terminées sur 30 jours ; les miennes ou toute l’équipe', async () => {
    assert.deepEqual((await lire('taches', { portee: 'equipe' })).chiffres, { aFaire: 3, enCours: 1, enRetard: 2, terminees: 1 });
    assert.deepEqual((await lire('taches', { portee: 'moi' })).chiffres, { aFaire: 1, enCours: 1, enRetard: 0, terminees: 0 }, 'Camille : la sienne et celle qu’elle a confiée');
    assert.deepEqual((await lire('taches', { portee: 'moi' }, teamA, leo, 'member')).chiffres, { aFaire: 2, enCours: 1, enRetard: 2, terminees: 1 });
  });

  await t.test('isolation : l’autre espace ne voit que ses lignes ; espace inconnu refusé', async () => {
    assert.deepEqual((await lire('demandes', {}, teamB)).chiffres, { recues: 1, delaiMoyenHeures: null, enAttente: 1, aRelancer: 0 });
    assert.equal((await lire('devis', {}, teamB)).chiffres.montantProposeCentimes, 999900);
    assert.equal((await lire('taches', { portee: 'equipe' }, teamB)).chiffres.aFaire, 1);
    assert.equal(chiffresEspaceSchema.safeParse({ espace: 'factures' }).success, false);
    assert.equal(chiffresEspaceSchema.parse({ espace: 'taches', portee: 'tout' }).portee, 'moi', 'portée inconnue : les miennes');
  });
});
