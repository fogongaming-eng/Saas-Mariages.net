/**
 * Recherche de la nouvelle interface (refonte du 8 déc. 2026) : clients, devis, tâches, prestations et réglages de
 * l'espace connecté, avec des liens vers les nouvelles pages. Base réelle (PGlite) ; jamais un résultat d'un autre espace.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '@/lib/db/schema';
import { rechercheSchema, rechercher } from '@/lib/portail/recherche';

test('recherche du portail : résultats de l’espace seulement, liens vers la nouvelle interface', async (t) => {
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
  const [lea] = await database.insert(schema.leads).values({ teamId: teamA.id, coupleName: 'Léa et Hugo', location: 'Annecy', status: 'devis' }).returning();
  await database.insert(schema.leads).values({ teamId: teamB.id, coupleName: 'Léa et Paul', status: 'nouveau' });
  assert.ok(lea);
  const [devis] = await database.insert(schema.quotes).values({ teamId: teamA.id, leadId: lea.id, lines: [], subtotalCents: 0, taxCents: 0, totalCents: 120000, validUntil: '2027-01-31', status: 'ENVOYÉ' }).returning();
  const [tache] = await database.insert(schema.workTasks).values({ teamId: teamA.id, leadId: lea.id, title: 'Rappeler Léa pour la dégustation', status: 'a_faire', createdById: camille.id }).returning();
  await database.insert(schema.priceItems).values({ teamId: teamA.id, name: 'Menu Léa (dégustation)', priceCents: 4500, unit: 'personne' });
  assert.ok(devis && tache);

  await t.test('nom d’un client : client, devis, tâche et prestation de l’espace, avec liens vers les nouvelles pages', async () => {
    const { resultats } = await rechercher({ team: teamA, user: camille }, 'Léa');
    const parType = (type: string) => resultats.filter((r) => r.type === type);
    assert.deepEqual(parType('client').map((r) => [r.titre, r.lien]), [['Léa et Hugo', `/demandes/${lea.id}`]]);
    assert.equal(parType('devis')[0]?.lien, `/demandes/${lea.id}`);
    assert.equal(parType('tache')[0]?.lien, `/taches?portee=equipe&tache=${tache.id}`);
    assert.deepEqual(parType('prestation').map((r) => r.lien), ['/devis'], 'la bibliothèque de la nouvelle page Devis et contrats');
    assert.equal(resultats.some((r) => r.titre === 'Léa et Paul'), false, 'jamais un client d’un autre espace');
  });

  await t.test('numéro de devis, lieu, réglage', async () => {
    assert.equal((await rechercher({ team: teamA, user: camille }, String(devis.id))).resultats.some((r) => r.type === 'devis'), true);
    assert.equal((await rechercher({ team: teamA, user: camille }, 'annecy')).resultats.some((r) => r.type === 'client'), true);
    assert.equal((await rechercher({ team: teamA, user: camille }, 'mot de passe')).resultats.some((r) => r.type === 'reglage'), true);
  });

  await t.test('isolation et cas limites : autre espace, texte vide, caractères spéciaux', async () => {
    const b = await rechercher({ team: teamB, user: bruno }, 'Léa');
    assert.deepEqual(b.resultats.filter((r) => r.type === 'client').map((r) => r.titre), ['Léa et Paul']);
    assert.equal(b.resultats.some((r) => r.type === 'tache' || r.type === 'devis'), false);
    assert.deepEqual((await rechercher({ team: teamA, user: camille }, '   ')).resultats, []);
    assert.equal((await rechercher({ team: teamA, user: camille }, '%_')).resultats.filter((r) => r.type !== 'reglage').length, 0);
    assert.equal(rechercheSchema.parse({ q: 'x'.repeat(300) }).q, '', 'texte trop long refusé (aucune recherche)');
  });
});
