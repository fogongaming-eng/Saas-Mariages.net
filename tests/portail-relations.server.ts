/**
 * Relations d'un élément de la bibliothèque (mission du 12 déc. 2026, suite de la phase 3) : ce qui touche le même
 * client (devis et contrats, fichiers reconnus à leur nom ou à leur dossier, tâches, e-mails), les fichiers du même
 * dossier Drive, et les rétroliens (les documents et e-mails qui mentionnent le numéro du devis ou le nom du fichier).
 * Chaque élément n'apparaît qu'une fois ; jamais une ligne d'un autre espace.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '@/lib/db/schema';
import { relationsElement } from '@/lib/portail/relations';

test('relations : client, dossier, rétroliens, tâches, e-mails ; dédoublonnées et isolées', async (t) => {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  (globalThis as typeof globalThis & { __db?: unknown }).__db = database;
  t.after(async () => { await client.close(); });

  const [teamA, teamB] = await database.insert(schema.teams).values([{ name: 'Traiteur A' }, { name: 'Studio B' }]).returning();
  assert.ok(teamA && teamB);
  const [lea, emma] = await database.insert(schema.leads).values([
    { teamId: teamA.id, coupleName: 'Léa & Thomas', status: 'gagne', depositReceived: true },
    { teamId: teamA.id, coupleName: 'Emma & Julien', status: 'devis' },
  ]).returning();
  const [leaB] = await database.insert(schema.leads).values({ teamId: teamB.id, coupleName: 'Léa & Thomas', status: 'devis' }).returning();
  assert.ok(lea && emma && leaB);
  const devis = (leadId: number, teamId: number, statut: schema.QuoteStatus, jour: string) =>
    ({ teamId, leadId, lines: [], subtotalCents: 0, taxCents: 0, totalCents: 120000, validUntil: '2027-01-31', status: statut, createdAt: new Date(`${jour}T10:00:00Z`) });
  const [ancien, signe, autreClient] = await database.insert(schema.quotes).values([
    devis(lea.id, teamA.id, 'ENVOYÉ', '2026-11-02'),
    devis(lea.id, teamA.id, 'SIGNÉ', '2026-11-20'),
    devis(emma.id, teamA.id, 'ENVOYÉ', '2026-11-21'),
  ]).returning();
  assert.ok(ancien && signe && autreClient);
  const numero = `DEV-${teamA.id}-${signe.id}`;

  const fichier = (googleId: string, name: string, extra: Partial<typeof schema.driveItems.$inferInsert> = {}) =>
    ({ teamId: teamA.id, googleId, name, kind: 'pdf', mimeType: 'application/pdf', modifiedAt: new Date('2026-11-25T10:00:00Z'), ...extra });
  await database.insert(schema.driveItems).values([
    fichier('dossierlea0001', 'Léa & Thomas', { kind: 'folder', mimeType: 'application/vnd.google-apps.folder' }),
    fichier('plantable00001', 'Plan de table.pdf', { parentGoogleId: 'dossierlea0001' }),
    fichier('facturelea0001', 'Facture Léa & Thomas.pdf', { parentGoogleId: 'dossierlea0001', contentText: `Acompte sur le devis ${numero.toLowerCase()}.` }),
    fichier('suivimariage01', 'Suivi des mariages', { kind: 'doc', mimeType: 'application/vnd.google-apps.document', contentText: 'Voir Facture Léa & Thomas pour le reste à payer.' }),
    fichier('notesdivers001', 'Notes diverses', { kind: 'doc', mimeType: 'application/vnd.google-apps.document', contentText: 'Rien à voir.' }),
    fichier('anciendevis001', 'Devis Léa & Thomas ancien.pdf', { trashed: true }),
  ]);
  await database.insert(schema.driveItems).values({ teamId: teamB.id, googleId: 'factureB00001', name: 'Facture Léa & Thomas.pdf', kind: 'pdf', contentText: `Mentionne ${numero}` });
  await database.insert(schema.workTasks).values([
    { teamId: teamA.id, title: 'Confirmer le menu', status: 'a_faire', leadId: lea.id },
    { teamId: teamA.id, title: 'Supprimée', status: 'a_faire', leadId: lea.id, deletedAt: new Date() },
    { teamId: teamB.id, title: 'Autre espace', status: 'a_faire', leadId: leaB.id },
  ]);
  const [boite] = await database.insert(schema.destinations).values({ teamId: teamA.id, kind: 'gmail', label: 'Boîte' }).returning();
  await database.insert(schema.mailItems).values([
    { teamId: teamA.id, destinationId: boite!.id, gmailId: 'm1', subject: 'Question sur le menu', category: 'couple', decidedBy: 'regle', leadId: lea.id, receivedAt: new Date('2026-11-26T10:00:00Z') },
    { teamId: teamA.id, destinationId: boite!.id, gmailId: 'm2', subject: 'Virement', body: `Bonjour, voici le virement pour ${numero}.`, category: 'administratif', decidedBy: 'regle', receivedAt: new Date('2026-11-27T10:00:00Z') },
  ]);
  const [rapport] = await database.insert(schema.reports).values({
    teamId: teamA.id, periodStart: '2026-11-01', periodEnd: '2026-11-30', metrics: {}, criteria: [], diagnosis: { works: [], fails: [], actions: [] }, suggestedTargets: {},
  }).returning();

  const lire = async (cle: string, team = teamA) => relationsElement({ team }, cle);
  const cles = (resultat: Awaited<ReturnType<typeof lire>>, groupe: string) =>
    resultat.ok ? (resultat.relations.groupes.find((g) => g.cle === groupe)?.elements.map((e) => e.cle) ?? []) : null;

  await t.test('contrat : devis du client, ses fichiers, rétroliens du numéro, tâches et e-mails', async () => {
    const r = await lire(`devis-${signe.id}`);
    assert.ok(r.ok);
    assert.deepEqual(r.relations.client, { demandeId: lea.id, nom: 'Léa & Thomas' });
    assert.deepEqual(r.relations.groupes.map((g) => g.cle), ['devis', 'fichiers', 'mentions', 'taches', 'emails']);
    assert.deepEqual(cles(r, 'devis'), [`devis:${ancien.id}`], 'l’autre devis du client, pas celui d’Emma');
    assert.deepEqual(cles(r, 'fichiers'), ['drive:facturelea0001', 'drive:plantable00001'], 'par son nom, ou par son dossier ; ni la corbeille ni le dossier lui-même');
    assert.deepEqual(cles(r, 'mentions'), ['email:2'], 'la facture qui cite le numéro est déjà parmi les fichiers du client');
    assert.deepEqual(cles(r, 'taches'), ['tache:1']);
    assert.deepEqual(cles(r, 'emails'), ['email:1']);
    const tache = r.relations.groupes.find((g) => g.cle === 'taches')!.elements[0]!;
    assert.equal(tache.lien, '/taches?portee=equipe&tache=1');
  });

  await t.test('fichier Drive : même dossier, client par le dossier, devis du client, rétroliens du nom', async () => {
    const plan = await lire('drive-plantable00001');
    assert.ok(plan.ok);
    assert.equal(plan.relations.client?.demandeId, lea.id, 'client reconnu au nom du dossier');
    assert.deepEqual(plan.relations.groupes.map((g) => g.cle), ['dossier', 'devis', 'taches', 'emails']);
    assert.deepEqual(cles(plan, 'dossier'), ['drive:facturelea0001']);
    assert.equal(plan.relations.groupes[0]!.titre, 'Même dossier : Léa & Thomas');
    assert.deepEqual(cles(plan, 'devis'), [`devis:${signe.id}`, `devis:${ancien.id}`]);
    const facture = await lire('drive:facturelea0001');
    assert.ok(facture.ok);
    assert.deepEqual(cles(facture, 'mentions'), ['drive:suivimariage01'], 'le document qui cite son nom');
  });

  await t.test('rapport et fichier sans lien : aucune relation ; isolation ; clés invalides', async () => {
    const r = await lire(`rapport-${rapport!.id}`);
    assert.ok(r.ok);
    assert.deepEqual(r.relations, { client: null, groupes: [] });
    const notes = await lire('drive-notesdivers001');
    assert.ok(notes.ok);
    assert.deepEqual(notes.relations.groupes, []);
    assert.deepEqual(await lire(`devis-${signe.id}`, teamB), { ok: false, erreur: 'Élément introuvable.', statut: 404 });
    const b = await lire('drive-factureB00001', teamB);
    assert.ok(b.ok && b.relations.client?.demandeId === leaB.id && cles(b, 'devis')?.length === 0 && cles(b, 'taches')?.join() === 'tache:3', 'l’espace B ne voit que ses lignes');
    assert.equal((await lire('drive-..%2F')).ok, false);
  });
});
