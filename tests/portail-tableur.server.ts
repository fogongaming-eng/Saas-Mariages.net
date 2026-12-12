/**
 * Tableur dans la nouvelle interface (refonte du 8 déc. 2026) : liste sans Google relié, ouverture refusée proprement,
 * enregistrement préparé comme l'ancienne page (et rien d'envoyé quand le contenu n'a pas changé), droits du
 * propriétaire, modèles de chaque espace. Base réelle (PGlite) ; sans Google, rien ne part chez Google.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { eq } from 'drizzle-orm';
import * as schema from '@/lib/db/schema';
import { payloadFromSnapshot, type UniverWorkbook } from '@/lib/google/workbook';
import { E2E_WORKBOOK_ID } from '@/lib/google/workbook-fixture';
import {
  corbeilleTableau, creerModele, enregistrementSchema, enregistrerTableau, listerTableaux, modifierModele, ouvrirTableau, repondreProposition,
  supprimerModele,
} from '@/lib/portail/tableur';

const CLASSEUR = {
  id: 'classeur', name: 'Essai', appVersion: '1', locale: 'frFR', styles: {}, sheetOrder: ['s1'],
  sheets: { s1: { id: 's1', name: 'Feuille 1', rowCount: 10, columnCount: 5, cellData: { 0: { 0: { v: 'Nom' }, 1: { v: 'Montant' } }, 1: { 0: { v: 'Léa' }, 1: { v: 1200, t: 2 } } } } },
} as unknown as UniverWorkbook;
const ID = 'tableurEssai0000001';

test('tableur du portail : liste, ouverture, enregistrement, droits et modèles', async (t) => {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  (globalThis as typeof globalThis & { __db?: unknown }).__db = database;
  t.after(async () => { await client.close(); });

  const [teamA, teamB] = await database.insert(schema.teams).values([{ name: 'Traiteur A' }, { name: 'Studio B' }]).returning();
  assert.ok(teamA && teamB);
  const proprietaire = { team: teamA, role: 'owner' as const };
  const membre = { team: teamA, role: 'member' as const };

  await t.test('sans Google relié : liste vide et explicite, ouverture refusée avec un message', async () => {
    const liste = await listerTableaux(proprietaire);
    assert.equal(liste.relie, false);
    assert.deepEqual(liste.tableaux, []);
    assert.deepEqual(liste.modeles, [], 'les modèles de l’espace restent lisibles sans Google');
    const ouverture = await ouvrirTableau(proprietaire, ID);
    assert.equal(ouverture.ok, false);
    assert.equal((await ouvrirTableau(proprietaire, '../x')).ok, false, 'identifiant invalide');
  });

  await t.test('enregistrement : contenu préparé comme l’ancienne page ; inchangé → rien n’est envoyé à Google', async () => {
    const entree = enregistrementSchema.parse({ spreadsheetId: ID, revision: null, snapshot: CLASSEUR, formulas: {} });
    const feuilles = payloadFromSnapshot(CLASSEUR, {}, ID, null, []).sheets;
    const empreinte = createHash('sha256').update(JSON.stringify(feuilles)).digest('hex').slice(0, 40);
    const inchange = await enregistrerTableau(proprietaire, { ...entree, empreinte }, () => assert.fail('aucun envoi'));
    assert.equal(inchange.ok && inchange.inchange, true);
    // Aperçu à l'ouverture : l'empreinte du contenu affiché, sans rien envoyer à Google.
    const apercu = await enregistrerTableau(proprietaire, { ...entree, apercu: true }, () => assert.fail('aucun envoi'));
    assert.equal(apercu.ok && apercu.empreinte, empreinte);
    const modifie = await enregistrerTableau(proprietaire, { ...entree, empreinte: 'ancienne' }, () => undefined);
    assert.equal(modifie.ok, false, 'sans Google, l’envoi échoue avec un message lisible');
    assert.equal(!modifie.ok && modifie.statut, 502);
    assert.equal(enregistrementSchema.safeParse({ spreadsheetId: ID, revision: null, snapshot: { pas: 'un classeur' } }).success, false);
  });

  await t.test('tableur d’essai : seulement avec E2E_FIXTURES=1, enregistrement préparé sans rien envoyer', async () => {
    assert.equal((await ouvrirTableau(proprietaire, E2E_WORKBOOK_ID)).ok, false);
    process.env.E2E_FIXTURES = '1';
    try {
      const ouvert = await ouvrirTableau(proprietaire, E2E_WORKBOOK_ID);
      assert.ok(ouvert.ok);
      const classeur = ouvert.ok ? ouvert.tableau.classeur : CLASSEUR;
      assert.ok(classeur.sheetOrder.length >= 1);
      const sauve = await enregistrerTableau(proprietaire, enregistrementSchema.parse({ spreadsheetId: E2E_WORKBOOK_ID, revision: null, snapshot: classeur, formulas: {} }), () => assert.fail('aucun envoi'));
      assert.equal(sauve.ok && !sauve.inchange, true);
    } finally {
      delete process.env.E2E_FIXTURES;
    }
  });

  await t.test('droits : propositions et corbeille réservées au propriétaire', async () => {
    const proposition = await repondreProposition(membre, { source: 'clients', accepter: true });
    assert.equal(!proposition.ok && proposition.statut, 403);
    const corbeille = await corbeilleTableau(membre, ID);
    assert.equal(!corbeille.ok && corbeille.statut, 403);
    assert.deepEqual(await repondreProposition(proprietaire, { source: 'devis', accepter: false }), { ok: true, id: null, message: 'C’est noté : Aumatly ne le proposera plus.' });
  });

  await t.test('modèles : créés dans l’espace, jamais supprimés depuis un autre', async () => {
    const cree = await creerModele(proprietaire, { nom: 'Plan de table', colonnes: 'Table, Invité, Régime' });
    assert.ok(cree.ok);
    const id = cree.ok ? cree.modele.id : 0;
    assert.deepEqual(cree.ok && cree.modele.columns, ['Table', 'Invité', 'Régime']);
    // Modifier : nom et colonnes ; un autre espace ne le trouve pas ; une liste de colonnes vide est refusée.
    const modifie = await modifierModele(proprietaire, id, { nom: 'Plan de table du dîner', colonnes: 'Table\nInvité\nRégime\nAllergies' });
    assert.deepEqual(modifie.ok && modifie.modele, { id, name: 'Plan de table du dîner', columns: ['Table', 'Invité', 'Régime', 'Allergies'] });
    const ailleurs = await modifierModele({ team: teamB }, id, { nom: 'Pirate', colonnes: 'X' });
    assert.equal(!ailleurs.ok && ailleurs.statut, 404);
    assert.equal((await modifierModele(proprietaire, id, { nom: 'Vide', colonnes: ' ; ' })).ok, false);
    const [enBase] = await database.select().from(schema.sheetTemplates).where(eq(schema.sheetTemplates.id, id));
    assert.equal(enBase?.name, 'Plan de table du dîner');
    await supprimerModele({ team: teamB }, id);
    assert.equal((await database.select().from(schema.sheetTemplates).where(eq(schema.sheetTemplates.id, id))).length, 1);
    await supprimerModele(proprietaire, id);
    assert.equal((await database.select().from(schema.sheetTemplates).where(eq(schema.sheetTemplates.id, id))).length, 0);
    assert.equal((await creerModele(proprietaire, { nom: 'Vide', colonnes: ' , ' })).ok, false);
  });
});
