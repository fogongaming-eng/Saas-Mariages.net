/**
 * Outils métier de l'assistant (mission du 12 déc. 2026, phase 5 ; décision du fondateur du 13 déc. : serveur d'outils
 * OpenAPI, sans dépendance). Document OpenAPI lisible par Open WebUI, exécution avec le contexte de la personne
 * connectée, entrées validées, avertissements sur ce qui est calculé ou rédigé par l'IA, jamais une donnée d'un autre
 * espace.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '@/lib/db/schema';
import { documentOpenAPI, executerOutil, OUTILS } from '@/lib/portail/outils-ia';

test('outils de l’assistant : document OpenAPI, recherche, ouverture, comparaison, chiffres, isolation', async (t) => {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  (globalThis as typeof globalThis & { __db?: unknown }).__db = database;
  t.after(async () => { await client.close(); });

  const [teamA, teamB] = await database.insert(schema.teams).values([{ name: 'Traiteur A' }, { name: 'Studio B' }]).returning();
  const [camille] = await database.insert(schema.users).values({ email: 'camille@a.fr', name: 'Camille', passwordHash: 'x' }).returning();
  assert.ok(teamA && teamB && camille);
  const [lea] = await database.insert(schema.leads).values({ teamId: teamA.id, coupleName: 'Léa & Thomas', status: 'devis', guests: 100 }).returning();
  const [paul] = await database.insert(schema.leads).values({ teamId: teamB.id, coupleName: 'Paul & Zoé', status: 'devis' }).returning();
  assert.ok(lea && paul);
  const ligne = (prix: number): schema.QuoteLine => ({ priceItemId: 0, name: 'Menu', unit: 'personne', quantity: 100, unitPriceCents: prix, vatRate: 10 });
  const [premier, second] = await database.insert(schema.quotes).values([
    { teamId: teamA.id, leadId: lea.id, lines: [ligne(6000)], subtotalCents: 600000, taxCents: 60000, totalCents: 660000, validUntil: '2099-01-31', status: 'ENVOYÉ', createdAt: new Date('2026-11-01T10:00:00Z') },
    { teamId: teamA.id, leadId: lea.id, lines: [ligne(6500)], subtotalCents: 650000, taxCents: 65000, totalCents: 715000, validUntil: '2099-01-31', status: 'VU', createdAt: new Date('2026-11-10T10:00:00Z') },
  ]).returning();
  const [devisB] = await database.insert(schema.quotes).values({ teamId: teamB.id, leadId: paul.id, lines: [], subtotalCents: 0, taxCents: 0, totalCents: 990000, validUntil: '2099-01-31', status: 'ENVOYÉ' }).returning();
  assert.ok(premier && second && devisB);

  const contexte = { team: teamA, user: camille, role: 'owner' };
  const lancer = (nom: string, entree: unknown, ctx = contexte) => executerOutil(ctx, nom, entree);

  await t.test('document OpenAPI : un chemin POST par outil, nommé, décrit, avec son schéma d’entrée', () => {
    const doc = documentOpenAPI();
    assert.equal(doc.openapi, '3.1.0');
    assert.equal(doc.info.title, 'Aumatly');
    assert.deepEqual(Object.keys(doc.paths).sort(), OUTILS.map((o) => `/${o.nom}`).sort());
    for (const outil of OUTILS) {
      const operation = doc.paths[`/${outil.nom}`]!.post;
      assert.equal(operation.operationId, outil.nom);
      assert.ok(operation.description.length > 40, `${outil.nom} : description utile au modèle`);
      assert.equal(operation.requestBody.content['application/json'].schema.type, 'object');
    }
    const cherche = doc.paths['/chercher_documents']!.post.requestBody.content['application/json'].schema as unknown as { properties: Record<string, { description?: string }> };
    assert.ok(cherche.properties.recherche?.description, 'chaque champ est décrit');
  });

  await t.test('chercher_documents : éléments de l’espace, montants lisibles, clés à rouvrir', async () => {
    const r = await lancer('chercher_documents', { recherche: 'léa' });
    assert.ok(r.ok);
    const resultat = r.resultat as { total: number; elements: { cle: string; montant: string | null }[] };
    assert.equal(resultat.total, 2);
    assert.deepEqual(resultat.elements.map((e) => e.cle).sort(), [`devis:${premier.id}`, `devis:${second.id}`].sort());
    assert.ok(resultat.elements.every((e) => e.montant?.endsWith('€')));
    const filtre = await lancer('chercher_documents', { nature: 'devis', client: paul.id });
    assert.ok(filtre.ok && (filtre.resultat as { total: number }).total === 0, 'le client d’un autre espace ne donne rien');
  });

  await t.test('ouvrir_document : la vue du devis et ses avertissements ; rien d’un autre espace', async () => {
    const r = await lancer('ouvrir_document', { cle: `devis:${second.id}` });
    assert.ok(r.ok);
    const resultat = r.resultat as { vue: { sorte: string; montants: { totalCentimes: number } }; avertissements: string[] };
    assert.equal(resultat.vue.sorte, 'devis');
    assert.equal(resultat.vue.montants.totalCentimes, 715000);
    assert.ok(resultat.avertissements.some((a) => a.includes('calcul')), 'les repères sont dits calculés');
    assert.deepEqual(await lancer('ouvrir_document', { cle: `devis:${devisB.id}` }), { ok: false, erreur: 'Élément introuvable.', statut: 404 });
  });

  await t.test('comparer_devis : écart de chaque devis avec le premier ; deux à cinq devis', async () => {
    const r = await lancer('comparer_devis', { cles: [`devis:${premier.id}`, `devis:${second.id}`] });
    assert.ok(r.ok);
    const lignes = (r.resultat as { devis: { cle: string; totalCentimes: number; ecartAvecLePremierCentimes: number }[] }).devis;
    assert.deepEqual(lignes.map((l) => [l.cle, l.totalCentimes, l.ecartAvecLePremierCentimes]), [[`devis:${premier.id}`, 660000, 0], [`devis:${second.id}`, 715000, 55000]]);
    const seul = await lancer('comparer_devis', { cles: [`devis:${premier.id}`] });
    assert.equal(seul.ok, false);
    const mele = await lancer('comparer_devis', { cles: [`devis:${premier.id}`, `devis:${devisB.id}`] });
    assert.deepEqual(mele, { ok: false, erreur: 'Élément introuvable.', statut: 404 });
  });

  await t.test('chiffres_espace et relations_document : ceux des services de l’espace', async () => {
    const chiffres = await lancer('chiffres_espace', { espace: 'devis' });
    assert.ok(chiffres.ok && (chiffres.resultat as { chiffres: { envoyes: number } }).chiffres.envoyes >= 0);
    const relations = await lancer('relations_document', { cle: `devis:${premier.id}` });
    assert.ok(relations.ok);
    assert.deepEqual((relations.resultat as { relations: { client: { nom: string } } }).relations.client.nom, 'Léa & Thomas');
  });

  await t.test('entrées invalides et outil inconnu refusés', async () => {
    const mauvais = await lancer('chercher_documents', { nature: 'pomme' });
    assert.equal(mauvais.ok, false);
    assert.equal(!mauvais.ok && mauvais.statut, 400);
    assert.deepEqual(await lancer('effacer_tout', {}), { ok: false, erreur: 'Outil inconnu.', statut: 404 });
  });
});
