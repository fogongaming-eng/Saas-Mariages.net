/**
 * Devis et contrats dans la nouvelle interface (refonte du 12 déc. 2026) : bibliothèque de prestations (propriétaire
 * seulement, prix validés, formules et options, copie, retrait), contrats (devis signé, acompte saisi), isolation entre
 * prestataires. Base réelle (PGlite) ; sans Google, l'onglet Tarifs n'est ni lu ni écrit.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { eq } from 'drizzle-orm';
import * as schema from '@/lib/db/schema';
import {
  dupliquerPrestation, enregistrerPrestation, listerContrats, listerPrestations, marquerAcompte, prestationSchema, retirerPrestation, signerDevis,
} from '@/lib/portail/devis';

test('devis et contrats du portail : bibliothèque, contrats, acompte', async (t) => {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  (globalThis as typeof globalThis & { __db?: unknown }).__db = database;
  t.after(async () => { await client.close(); });

  const [teamA, teamB] = await database.insert(schema.teams).values([{ name: 'Traiteur A' }, { name: 'Studio B' }]).returning();
  const [camille, marc] = await database.insert(schema.users).values([
    { email: 'camille@a.fr', passwordHash: 'x' }, { email: 'marc@a.fr', passwordHash: 'x' },
  ]).returning();
  assert.ok(teamA && teamB && camille && marc);
  const proprietaire = { team: teamA, user: camille, role: 'owner' as const };
  const membre = { team: teamA, user: marc, role: 'member' as const };
  const autre = { team: teamB, user: camille, role: 'owner' as const };
  const menu = prestationSchema.parse({
    nom: 'Menu mariage', categorie: 'Menus', prix: '85,50', unite: 'par personne', tva: '10', dureeHeures: '4', dureeMinutes: '30',
    quantiteParDefaut: '100', formules: [{ nom: 'Formule prestige', prix: '120' }], options: [{ nom: 'Pièce montée', prix: 450 }],
  });
  let idMenu = 0;

  await t.test('bibliothèque : le propriétaire crée, le membre lit sans modifier, un prix illisible est refusé', async () => {
    assert.equal((await enregistrerPrestation(membre, menu)).ok, false);
    const cree = await enregistrerPrestation(proprietaire, menu);
    assert.ok(cree.ok, !cree.ok ? cree.erreur : '');
    idMenu = cree.ok ? cree.id : 0;
    const liste = await listerPrestations(membre);
    assert.equal(liste.gerer, false);
    assert.equal(liste.relie, false);
    const [lu] = liste.prestations;
    assert.equal(lu?.prixCentimes, 8550, 'le prix saisi par le prestataire, au centime près');
    assert.equal(lu?.dureeMinutes, 270);
    assert.deepEqual(lu?.formules, [{ nom: 'Formule prestige', prixCentimes: 12000 }]);
    assert.deepEqual(lu?.options, [{ nom: 'Pièce montée', prixCentimes: 45000 }]);
    assert.deepEqual(liste.categories, ['Menus']);
    const illisible = await enregistrerPrestation(proprietaire, { ...menu, nom: 'Boissons', prix: 'environ 10' });
    assert.equal(!illisible.ok && illisible.statut, 400);
    assert.deepEqual((await listerPrestations(autre)).prestations, [], 'rien chez un autre prestataire');
  });

  await t.test('modifier, dupliquer, retirer : jamais la prestation d’un autre espace', async () => {
    assert.equal((await enregistrerPrestation(autre, { ...menu, prix: '1' }, idMenu)).ok, false, 'modification depuis un autre espace refusée');
    const modifie = await enregistrerPrestation(proprietaire, { ...menu, prix: '90' }, idMenu);
    assert.ok(modifie.ok);
    const copie = await dupliquerPrestation(proprietaire, idMenu);
    assert.ok(copie.ok);
    const noms = (await listerPrestations(proprietaire)).prestations.map((p) => p.nom).sort();
    assert.deepEqual(noms, ['Menu mariage', 'Menu mariage (copie)']);
    assert.equal((await dupliquerPrestation(autre, idMenu)).ok, false);
    assert.equal((await retirerPrestation(autre, idMenu)).ok, false);
    assert.equal((await retirerPrestation(membre, idMenu)).ok, false);
    assert.ok((await retirerPrestation(proprietaire, idMenu)).ok);
    assert.deepEqual((await listerPrestations(proprietaire)).prestations.map((p) => p.nom), ['Menu mariage (copie)']);
  });

  await t.test('contrats : devis préparé puis signé, montant du devis, acompte saisi ; isolation', async () => {
    const [lea] = await database.insert(schema.leads).values({ teamId: teamA.id, coupleName: 'Léa & Thomas', source: 'manuel', weddingDate: '2027-06-12' }).returning();
    const [chezB] = await database.insert(schema.leads).values({ teamId: teamB.id, coupleName: 'Chez B', source: 'manuel' }).returning();
    assert.ok(lea && chezB);
    // Ligne saisie hors catalogue (priceItemId 0), comme les devis d'essai.
    const ligne: schema.QuoteLine = { priceItemId: 0, name: 'Menu', unit: 'par personne', quantity: 100, unitPriceCents: 9000, vatRate: 10 };
    const [devis] = await database.insert(schema.quotes).values({
      teamId: teamA.id, leadId: lea.id, lines: [ligne], subtotalCents: 900000, taxCents: 90000, totalCents: 990000, validUntil: '2027-01-31',
    }).returning();
    assert.ok(devis);

    const avant = await listerContrats(proprietaire);
    assert.deepEqual(avant.lignes.map((l) => [l.client, l.etat, l.totalCentimes]), [['Léa & Thomas', 'prepare', 990000]]);
    assert.deepEqual(avant.resume, { signes: 0, montantSigneCentimes: 0, acomptesRecus: 0 });
    assert.deepEqual((await listerContrats(autre)).lignes, [], 'rien chez un autre prestataire');

    const ailleurs = await signerDevis(autre, { demandeId: lea.id, devisId: devis.id });
    assert.equal(!ailleurs.ok && ailleurs.statut, 404);
    assert.ok((await signerDevis(proprietaire, { demandeId: lea.id, devisId: devis.id })).ok);
    const [signee] = await database.select().from(schema.leads).where(eq(schema.leads.id, lea.id));
    assert.equal(signee?.status, 'gagne');
    assert.equal(signee?.signedAmount, 9900);
    const apres = await listerContrats(proprietaire);
    assert.deepEqual(apres.resume, { signes: 1, montantSigneCentimes: 990000, acomptesRecus: 0 });

    assert.equal(!(await marquerAcompte(autre, lea.id, true)).ok, true, 'acompte d’un autre espace refusé');
    assert.ok((await marquerAcompte(proprietaire, lea.id, true)).ok);
    assert.equal((await listerContrats(proprietaire)).resume.acomptesRecus, 1);
  });
});
