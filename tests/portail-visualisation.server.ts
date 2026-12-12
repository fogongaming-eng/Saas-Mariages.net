/**
 * Vue « œil » d'un élément de la bibliothèque (mission du 12 déc. 2026, phase 4) : devis et contrats d'Aumatly
 * (montants du devis, répartition par catégorie, indicateurs calculés et dits comme tels, autres devis du même client),
 * fichiers de l'index Drive et rapports. Base réelle (PGlite) ; jamais un élément d'un autre espace.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '@/lib/db/schema';
import { cleSchema, visualiser } from '@/lib/portail/visualisation';

test('vue œil : devis, contrat, fichier Drive, rapport ; isolation et clés invalides', async (t) => {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  (globalThis as typeof globalThis & { __db?: unknown }).__db = database;
  t.after(async () => { await client.close(); });

  const [teamA, teamB] = await database.insert(schema.teams).values([{ name: 'Traiteur A' }, { name: 'Studio B' }]).returning();
  assert.ok(teamA && teamB);
  const [lea, emma] = await database.insert(schema.leads).values([
    { teamId: teamA.id, coupleName: 'Léa & Thomas', status: 'devis', weddingDate: '2027-06-14', guests: 100, location: 'Annecy', budget: 10000 },
    { teamId: teamA.id, coupleName: 'Emma & Julien', status: 'gagne', signedAmount: 3000, depositReceived: true },
  ]).returning();
  const [paul] = await database.insert(schema.leads).values({ teamId: teamB.id, coupleName: 'Paul & Zoé', status: 'devis' }).returning();
  assert.ok(lea && emma && paul);
  const [menu, cocktail] = await database.insert(schema.priceItems).values([
    { teamId: teamA.id, name: 'Menu mariage', priceCents: 6500, unit: 'personne', category: 'Repas' },
    { teamId: teamA.id, name: 'Cocktail', priceCents: 1200, unit: 'personne', category: 'Apéritif' },
  ]).returning();
  assert.ok(menu && cocktail);
  const lignes: schema.QuoteLine[] = [
    { priceItemId: menu.id, name: 'Menu mariage', unit: 'personne', quantity: 100, unitPriceCents: 6500, vatRate: 10 },
    { priceItemId: cocktail.id, name: 'Cocktail', unit: 'personne', quantity: 100, unitPriceCents: 1200, vatRate: 10 },
    { priceItemId: 0, name: 'Déplacement', unit: 'forfait', quantity: 1, unitPriceCents: 15000, vatRate: 20 },
  ];
  // 650 000 + 120 000 + 15 000 = 785 000 HT ; remise 5 % (39 250) ; TVA 76 000 ; total 821 750 (calculateQuote).
  const [ancien, actuel, contrat] = await database.insert(schema.quotes).values([
    { teamId: teamA.id, leadId: lea.id, lines: lignes.slice(0, 1), subtotalCents: 650000, taxCents: 65000, totalCents: 715000, validUntil: '2026-01-31', status: 'ENVOYÉ', createdAt: new Date('2025-12-01T10:00:00Z') },
    { teamId: teamA.id, leadId: lea.id, lines: lignes, subtotalCents: 785000, discountPercent: 5, discountCents: 39250, taxCents: 76000, totalCents: 821750, validUntil: '2099-12-31', status: 'VU' },
    { teamId: teamA.id, leadId: emma.id, lines: lignes.slice(1, 2), subtotalCents: 120000, taxCents: 12000, totalCents: 132000, validUntil: '2099-12-31', status: 'SIGNÉ' },
  ]).returning();
  const [devisB] = await database.insert(schema.quotes).values({ teamId: teamB.id, leadId: paul.id, lines: [], subtotalCents: 0, taxCents: 0, totalCents: 0, validUntil: '2099-12-31', status: 'ENVOYÉ' }).returning();
  assert.ok(ancien && actuel && contrat && devisB);
  await database.insert(schema.driveItems).values([
    { teamId: teamA.id, googleId: 'facture000001', name: 'Facture traiteur Léa & Thomas.pdf', kind: 'pdf', mimeType: 'application/pdf', aiSummary: 'Facture de 3 200 €.', aiTags: ['facture'], contentText: 'Facture n° 12. Total 3 200 €.', size: 24000, ownerName: 'Camille' },
    { teamId: teamB.id, googleId: 'factureB0001', name: 'Facture B.pdf', kind: 'pdf' },
  ]);
  const [rapport] = await database.insert(schema.reports).values({
    teamId: teamA.id, periodStart: '2026-11-01', periodEnd: '2026-11-30',
    metrics: { demandes: 12, signees: 3, delaiMoyenHeures: 4.5, bySource: [{ source: 'mariages.net', received: 9, won: 2 }, { source: 'manuel' }] },
    criteria: [{ key: 'winRatePct', label: 'Taux de signature', unit: '%', direction: 'min', target: 20, actual: 25, status: 'ok' }, { label: 'cassé' }],
    diagnosis: { works: ['Réponses rapides'], fails: ['Peu de relances'], actions: ['Relancer sous 48 h'] }, suggestedTargets: { signees: 4 }, narrative: 'Bon mois.',
  }).returning();
  assert.ok(rapport);

  const vue = async (cle: string, team = teamA) => visualiser({ team }, cle);

  await t.test('devis : montants enregistrés, lignes, répartition par catégorie, indicateurs, autres devis du client', async () => {
    const resultat = await vue(`devis-${actuel.id}`);
    assert.ok(resultat.ok && resultat.vue.sorte === 'devis');
    const v = resultat.vue;
    assert.equal(v.nature, 'devis');
    assert.equal(v.etat, 'Vu par le client');
    assert.deepEqual(v.montants, { sousTotalCentimes: 785000, remisePourcent: 5, remiseCentimes: 39250, horsTaxeCentimes: 745750, tvaCentimes: 76000, totalCentimes: 821750 }, 'ceux du devis, jamais recalculés');
    assert.deepEqual(v.lignes.map((l) => [l.nom, l.categorie, l.totalHtCentimes]), [['Menu mariage', 'Repas', 650000], ['Cocktail', 'Apéritif', 120000], ['Déplacement', null, 15000]]);
    assert.deepEqual(v.parCategorie.map((c) => [c.categorie, c.totalHtCentimes, c.part]), [['Repas', 650000, 83], ['Apéritif', 120000, 15], ['Sans catégorie', 15000, 2]]);
    assert.equal(v.indicateurs.prixParInviteCentimes, 8218, 'total TTC divisé par les 100 invités de la demande');
    assert.equal(v.indicateurs.ecartBudgetCentimes, -178250, 'budget de 10 000 € annoncé par le couple');
    assert.ok(v.indicateurs.joursValidite !== null && v.indicateurs.joursValidite > 0);
    assert.deepEqual(v.autresDevis.map((d) => [d.numero, d.ecartCentimes]), [[ancien.id, 715000 - 821750]]);
    assert.equal(v.client.nom, 'Léa & Thomas');
    assert.equal(v.lienPdf, `/api/quotes/${actuel.id}/pdf`);
    assert.equal(v.prestataire, 'Traiteur A');
  });

  await t.test('contrat : devis signé, montant signé saisi, acompte, pas de validité qui court', async () => {
    const resultat = await vue(`devis-${contrat.id}`);
    assert.ok(resultat.ok && resultat.vue.sorte === 'devis');
    assert.equal(resultat.vue.nature, 'contrat');
    assert.equal(resultat.vue.client.montantSigneCentimes, 300000);
    assert.equal(resultat.vue.client.acompteRecu, true);
    assert.equal(resultat.vue.indicateurs.joursValidite, null, 'un contrat signé n’expire pas');
    assert.equal(resultat.vue.indicateurs.prixParInviteCentimes, null, 'nombre d’invités inconnu : rien d’inventé');
  });

  await t.test('fichier Drive : nature, client reconnu, résumé de l’IA, début du texte, liens', async () => {
    const resultat = await vue('drive-facture000001');
    assert.ok(resultat.ok && resultat.vue.sorte === 'fichier');
    assert.equal(resultat.vue.nature, 'facture');
    assert.equal(resultat.vue.client?.demandeId, lea.id);
    assert.equal(resultat.vue.resume, 'Facture de 3 200 €.');
    assert.equal(resultat.vue.debutTexte, 'Facture n° 12. Total 3 200 €.');
    assert.equal(resultat.vue.lienPage, '/fichiers?fichier=facture000001');
    assert.equal(resultat.vue.apercuPdf, '/api/drive/apercu/facture000001', 'le PDF est montré par Aumatly, sans cadre Google');
    assert.equal(resultat.vue.miniature, null);
  });

  await t.test('rapport : période, diagnostic, indicateurs chiffrés, objectifs', async () => {
    const resultat = await vue(`rapport-${rapport.id}`);
    assert.ok(resultat.ok && resultat.vue.sorte === 'rapport');
    assert.deepEqual(resultat.vue.diagnostic.actions, ['Relancer sous 48 h']);
    assert.deepEqual(resultat.vue.indicateurs, [{ cle: 'delaiMoyenHeures', valeur: 4.5 }, { cle: 'demandes', valeur: 12 }, { cle: 'signees', valeur: 3 }], 'chiffres du rapport, dans l’ordre des noms');
    assert.deepEqual(resultat.vue.objectifs, [{ cle: 'signees', valeur: 4 }]);
    assert.deepEqual(resultat.vue.criteres, [{ libelle: 'Taux de signature', unite: '%', sens: 'min', objectif: 20, reel: 25, etat: 'ok' }], 'entrée mal formée écartée');
    assert.deepEqual(resultat.vue.parSource, [{ source: 'mariages.net', recues: 9, signees: 2 }]);
  });

  await t.test('isolation et clés : rien d’un autre espace, clé inconnue refusée', async () => {
    assert.deepEqual(await vue(`devis-${devisB.id}`), { ok: false, erreur: 'Élément introuvable.', statut: 404 });
    assert.deepEqual(await vue('drive-factureB0001'), { ok: false, erreur: 'Élément introuvable.', statut: 404 });
    assert.deepEqual(await vue(`rapport-${rapport.id}`, teamB), { ok: false, erreur: 'Élément introuvable.', statut: 404 });
    assert.equal((await vue('devis-abc')).ok, false);
    assert.equal(cleSchema.safeParse('drive-../../etc').success, false);
    assert.equal(cleSchema.safeParse(`devis-${actuel.id}`).success, true);
    const parLaBibliotheque = await vue(`devis:${actuel.id}`);
    assert.ok(parLaBibliotheque.ok && parLaBibliotheque.vue.sorte === 'devis' && parLaBibliotheque.vue.numero === actuel.id, 'la clé de la bibliothèque est acceptée telle quelle');
  });
});
