/**
 * Clients et prospects dans la nouvelle interface (refonte du 8 déc. 2026) : annuaire de l'espace, import d'un fichier,
 * ajout du mariage à Google Agenda. Base réelle (PGlite) ; chaque espace ne voit et n'importe que chez lui.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { eq } from 'drizzle-orm';
import * as schema from '@/lib/db/schema';
import { ajouterAgenda, importerClients, listerClients } from '@/lib/portail/clients';

test('clients du portail : annuaire, import et agenda, chacun chez soi', async (t) => {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  (globalThis as typeof globalThis & { __db?: unknown }).__db = database;
  t.after(async () => { await client.close(); });

  const [teamA, teamB] = await database.insert(schema.teams).values([{ name: 'Traiteur A' }, { name: 'Studio B' }]).returning();
  const [camille, bruno] = await database.insert(schema.users).values([
    { email: 'camille@a.fr', name: 'Camille', passwordHash: 'x' },
    { email: 'bruno@b.fr', name: 'Bruno', passwordHash: 'x' },
  ]).returning();
  assert.ok(teamA && teamB && camille && bruno);
  const ancien = new Date(Date.now() - 10 * 86_400_000);
  const [lea, chloe] = await database.insert(schema.leads).values([
    { teamId: teamA.id, coupleName: 'Léa et Hugo', weddingDate: '2027-06-12', status: 'devis', lastContactAt: new Date() },
    { teamId: teamA.id, coupleName: 'Chloé et Marc', status: 'nouveau', createdAt: ancien },
  ]).returning();
  const [coupleB] = await database.insert(schema.leads).values({ teamId: teamB.id, coupleName: 'Couple B', status: 'nouveau' }).returning();
  assert.ok(lea && chloe && coupleB);
  await database.insert(schema.quotes).values({ teamId: teamA.id, leadId: lea.id, lines: [], subtotalCents: 0, taxCents: 0, totalCents: 0, validUntil: '2027-01-31', status: 'ENVOYÉ' });

  await t.test('annuaire : les clients de l’espace, dernier contact en tête, avec le nombre de devis', async () => {
    const { clients } = await listerClients(teamA.id);
    assert.deepEqual(clients.map((c) => c.coupleName), ['Léa et Hugo', 'Chloé et Marc']);
    assert.equal(clients[0]?.devis, 1);
    assert.equal(clients[1]?.devis, 0);
    assert.equal(clients[0]?.dateLabel.includes('2027'), true);
  });

  await t.test('isolation : un autre espace ne voit que ses clients', async () => {
    const { clients } = await listerClients(teamB.id);
    assert.deepEqual(clients.map((c) => c.id), [coupleB.id]);
  });

  await t.test('import CSV : une demande par ligne, aucun doublon au réimport', async () => {
    const csv = Buffer.from('Nom;E-mail;Date du mariage\nInès et Karim;ines@exemple.fr;18/09/2027\nSarah et Nicolas;sarah@exemple.fr;\n', 'utf8');
    const premier = await importerClients({ team: teamA, user: camille }, { name: 'clients.csv', bytes: csv });
    assert.deepEqual(premier, { ok: true, importes: 2 });
    const second = await importerClients({ team: teamA, user: camille }, { name: 'clients.csv', bytes: csv });
    assert.deepEqual(second, { ok: true, importes: 0 });
    const lignes = await database.select().from(schema.leads).where(eq(schema.leads.teamId, teamA.id));
    assert.equal(lignes.filter((l) => l.source === 'import').length, 2);
    assert.equal((await database.select().from(schema.leads).where(eq(schema.leads.teamId, teamB.id))).length, 1, 'rien n’arrive dans un autre espace');
  });

  await t.test('import : erreurs claires (fichier vide, colonnes non reconnues)', async () => {
    const vide = await importerClients({ team: teamA, user: camille }, { name: 'vide.csv', bytes: Buffer.alloc(0) });
    assert.equal(vide.ok, false);
    const inconnu = await importerClients({ team: teamA, user: camille }, { name: 'x.csv', bytes: Buffer.from('Colonne;Autre\n1;2\n') });
    assert.equal(inconnu.ok, false);
    assert.equal(!inconnu.ok && /première ligne/.test(inconnu.erreur), true);
  });

  await t.test('agenda : introuvable depuis un autre espace, date exigée, Google non relié signalé', async () => {
    const etranger = await ajouterAgenda({ team: teamB }, lea.id);
    assert.equal(!etranger.ok && etranger.statut, 404);
    const sansDate = await ajouterAgenda({ team: teamA }, chloe.id);
    assert.equal(!sansDate.ok && sansDate.statut, 400);
    const sansGoogle = await ajouterAgenda({ team: teamA }, lea.id);
    assert.equal(sansGoogle.ok, false);
    assert.equal(!sansGoogle.ok && sansGoogle.statut, 400, !sansGoogle.ok ? sansGoogle.erreur : '');
  });
});
