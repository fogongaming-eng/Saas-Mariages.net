/**
 * Documents dans la nouvelle interface (refonte du 8 déc. 2026) : seuls les documents de l'espace s'ouvrent (Drive
 * indexé de l'équipe ou document Aumatly relié), le document d'essai n'existe qu'avec E2E_FIXTURES=1, et les demandes
 * proposées à l'IA sont celles de l'équipe. Base réelle (PGlite) ; sans Google, rien ne part chez Google.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '@/lib/db/schema';
import { E2E_DOCUMENT_ID } from '@/lib/google/workbook-fixture';
import { enregistrementDocumentSchema, enregistrerDocument, listerDocuments, ouvrirDocument } from '@/lib/portail/documents';

const DOC_A = 'documentEquipeA00001';
const FEUILLE_A = 'tableurEquipeA000001';

test('documents du portail : espace, essai, demandes pour l’IA, enregistrement', async (t) => {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  (globalThis as typeof globalThis & { __db?: unknown }).__db = database;
  t.after(async () => { await client.close(); });

  const [teamA, teamB] = await database.insert(schema.teams).values([{ name: 'Traiteur A' }, { name: 'Studio B' }]).returning();
  assert.ok(teamA && teamB);
  await database.insert(schema.leads).values([
    { teamId: teamA.id, coupleName: 'Léa & Thomas', source: 'manuel' },
    { teamId: teamB.id, coupleName: 'Chez B', source: 'manuel' },
  ]);
  await database.insert(schema.driveItems).values([
    { teamId: teamA.id, googleId: DOC_A, name: 'Devis Léa', kind: 'doc', mimeType: 'application/vnd.google-apps.document' },
    { teamId: teamA.id, googleId: FEUILLE_A, name: 'Budget', kind: 'sheet', mimeType: 'application/vnd.google-apps.spreadsheet' },
  ]);
  const a = { team: teamA };
  const b = { team: teamB };

  await t.test('sans Google relié : aucun document relié, message explicite', async () => {
    assert.deepEqual(await listerDocuments(a), { relie: false, documents: [] });
  });

  await t.test('ouverture : identifiant invalide, hors de l’espace, tableur, autre équipe', async () => {
    assert.equal((await ouvrirDocument(a, '../etc')).ok, false);
    const ailleurs = await ouvrirDocument(a, 'documentInconnu00001');
    assert.equal(!ailleurs.ok && ailleurs.statut, 404);
    assert.equal(!(await ouvrirDocument(a, FEUILLE_A)).ok, true, 'un tableur ne s’ouvre pas comme un document');
    const autreEquipe = await ouvrirDocument(b, DOC_A);
    assert.equal(!autreEquipe.ok && autreEquipe.statut, 404);
    const sansGoogle = await ouvrirDocument(a, DOC_A);
    assert.equal(!sansGoogle.ok && sansGoogle.statut, 502, 'document de l’espace, Google non relié : message, pas de plantage');
  });

  await t.test('document d’essai : seulement avec E2E_FIXTURES=1 ; modèles et demandes de l’équipe', async () => {
    assert.equal((await ouvrirDocument(a, E2E_DOCUMENT_ID)).ok, false);
    process.env.E2E_FIXTURES = '1';
    try {
      const ouvert = await ouvrirDocument(a, E2E_DOCUMENT_ID);
      assert.ok(ouvert.ok);
      if (!ouvert.ok) return;
      assert.match(ouvert.document.contenu, /Léa & Thomas/);
      assert.equal(ouvert.ia.modeles.length, 7);
      assert.deepEqual(ouvert.ia.demandes.map((demande) => demande.nom), ['Léa & Thomas']);
      assert.equal((await enregistrerDocument(a, E2E_DOCUMENT_ID, 'Nouveau texte')).ok, true);
    } finally {
      delete process.env.E2E_FIXTURES;
    }
  });

  await t.test('enregistrement : hors de l’espace refusé, taille plafonnée, Google non relié → message', async () => {
    const ailleurs = await enregistrerDocument(b, DOC_A, 'x');
    assert.equal(!ailleurs.ok && ailleurs.statut, 404);
    const sansGoogle = await enregistrerDocument(a, DOC_A, 'Texte');
    assert.equal(!sansGoogle.ok && sansGoogle.statut, 502);
    assert.equal(enregistrementDocumentSchema.safeParse({ contenu: 'x'.repeat(100_001) }).success, false);
  });
});
