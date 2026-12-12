/**
 * Bibliothèque de la nouvelle interface (mission du 12 déc. 2026, phase 3) : devis et contrats d'Aumatly, rapports et
 * fichiers de l'index Drive en un seul endroit, classés par nature, origine, client et date, avec recherche, filtres et
 * vue d'ensemble. Base réelle (PGlite) ; jamais un document d'un autre espace.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '@/lib/db/schema';
import { bibliothequeSchema, listerBibliotheque, natureFichier } from '@/lib/portail/bibliotheque';

test('natureFichier : factures, contrats et devis reconnus au nom ou aux étiquettes, sinon la sorte du fichier', () => {
  const f = (name: string, kind = 'pdf', aiTags: string[] = []) => natureFichier({ name, kind, aiTags });
  assert.equal(f('Facture traiteur 2026.pdf'), 'facture');
  assert.equal(f('scan_0042.pdf', 'pdf', ['Facture']), 'facture', 'étiquette posée par l’IA');
  assert.equal(f('lea_devis_v2.pdf'), 'devis', 'mot séparé par des tirets bas');
  assert.equal(f('Contrats signés 2027', 'doc'), 'contrat');
  assert.equal(f('Devise et taux.pdf'), 'document', 'devise n’est pas un devis');
  assert.equal(f('Refacturation.pdf'), 'document', 'un mot qui contient « facturation » n’est pas une facture');
  assert.equal(f('Plan de table', 'sheet'), 'tableau');
  assert.equal(f('Photo salle.jpg', 'image'), 'media');
  assert.equal(f('Présentation', 'slides'), 'document');
  assert.equal(f('archive.zip', 'other'), 'autre');
  assert.equal(f('Mariages 2027', 'folder'), null, 'un dossier n’est pas un document');
});

test('bibliothèque du portail : documents de l’espace, filtres, vue d’ensemble, isolation', async (t) => {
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
  const [lea, emma, perdu] = await database.insert(schema.leads).values([
    { teamId: teamA.id, coupleName: 'Léa & Thomas', status: 'devis' },
    { teamId: teamA.id, coupleName: 'Emma & Julien', status: 'gagne', depositReceived: false },
    { teamId: teamA.id, coupleName: 'Nina & Sam', status: 'perdu' },
  ]).returning();
  const [paul] = await database.insert(schema.leads).values({ teamId: teamB.id, coupleName: 'Paul & Zoé', status: 'devis' }).returning();
  assert.ok(lea && emma && perdu && paul);
  const devis = (teamId: number, leadId: number, status: schema.QuoteStatus, totalCents: number) =>
    ({ teamId, leadId, lines: [], subtotalCents: totalCents, taxCents: 0, totalCents, validUntil: '2027-03-31', status });
  const [envoye, brouillon, signe, devisPerdu] = await database.insert(schema.quotes).values([
    devis(teamA.id, lea.id, 'ENVOYÉ', 320000),
    devis(teamA.id, lea.id, 'BROUILLON', 300000),
    devis(teamA.id, emma.id, 'VU', 1122000),
    devis(teamA.id, perdu.id, 'ENVOYÉ', 90000),
  ]).returning();
  const [devisB] = await database.insert(schema.quotes).values(devis(teamB.id, paul.id, 'ENVOYÉ', 50000)).returning();
  assert.ok(envoye && brouillon && signe && devisPerdu && devisB);
  await database.insert(schema.reports).values({
    teamId: teamA.id, periodStart: '2026-11-01', periodEnd: '2026-11-30', metrics: {}, criteria: [],
    diagnosis: { works: [], fails: [], actions: [] }, suggestedTargets: {}, narrative: 'Novembre : trois demandes signées.',
  });
  const recent = new Date();
  const ancien = new Date('2025-01-15T10:00:00Z');
  const fichier = (teamId: number, googleId: string, name: string, kind: string, extra: Partial<typeof schema.driveItems.$inferInsert> = {}) =>
    ({ teamId, googleId, name, kind, modifiedAt: recent, webViewLink: `https://drive.google.com/file/d/${googleId}/view`, ...extra });
  await database.insert(schema.driveItems).values([
    fichier(teamA.id, 'facture000001', 'Facture traiteur 2026.pdf', 'pdf'),
    fichier(teamA.id, 'contrat000001', 'Contrat Léa & Thomas', 'doc', { aiSummary: 'Contrat de prestation traiteur.' }),
    fichier(teamA.id, 'tableau00001', 'Plan de table', 'sheet'),
    fichier(teamA.id, 'photo0000001', 'Photo salle.jpg', 'image', { modifiedAt: ancien }),
    fichier(teamA.id, 'menu00000001', 'Menu du mariage', 'doc', { contentText: 'Dégustation prévue le 3 mars ; entrées froides.' }),
    fichier(teamA.id, 'dossier00001', 'Mariages 2027', 'folder'),
    fichier(teamA.id, 'corbeille001', 'Ancien devis.pdf', 'pdf', { trashed: true }),
    fichier(teamB.id, 'factureB0001', 'Facture studio B.pdf', 'pdf'),
  ]);
  await database.insert(schema.managedSpreadsheets).values({ teamId: teamA.id, source: 'clients', spreadsheetId: 'tableau00001', title: 'Plan de table' });
  await database.insert(schema.driveSyncState).values({ teamId: teamA.id, lastSyncAt: recent });

  const filtre = (entree: Record<string, unknown> = {}) => bibliothequeSchema.parse(entree);
  const a = (entree: Record<string, unknown> = {}) => listerBibliotheque({ team: teamA }, filtre(entree));

  await t.test('chaque document a sa nature, son origine, son client et sa page', async () => {
    const biblio = await a();
    const parCle = new Map(biblio.elements.map((e) => [e.cle, e]));
    assert.equal(parCle.get(`devis:${envoye.id}`)?.nature, 'devis');
    assert.equal(parCle.get(`devis:${envoye.id}`)?.lien, `/demandes/${lea.id}`);
    assert.equal(parCle.get(`devis:${envoye.id}`)?.montantCentimes, 320000, 'montant du devis, jamais recalculé');
    assert.equal(parCle.get(`devis:${signe.id}`)?.nature, 'contrat', 'dernier devis d’une demande signée');
    assert.equal(parCle.get(`devis:${signe.id}`)?.etat, 'Acompte en attente');
    assert.equal(parCle.get(`devis:${devisPerdu.id}`)?.etat, 'Demande perdue');
    assert.equal(parCle.get(`devis:${brouillon.id}`)?.etat, 'Brouillon');
    assert.equal(parCle.get('drive:facture000001')?.nature, 'facture');
    assert.equal(parCle.get('drive:facture000001')?.lien, '/fichiers?fichier=facture000001');
    assert.equal(parCle.get('drive:contrat000001')?.demandeId, lea.id, 'client reconnu au nom du fichier');
    assert.equal(parCle.get('drive:contrat000001')?.lien, '/documents/contrat000001');
    assert.equal(parCle.get('drive:tableau00001')?.origine, 'aumatly', 'tableau tenu par Aumatly');
    assert.equal(parCle.get('drive:tableau00001')?.lien, '/tableur/tableau00001');
    assert.equal(biblio.elements.some((e) => e.titre.startsWith('Rapport du 1 novembre 2026')), true);
    assert.equal(parCle.has('drive:dossier00001') || parCle.has('drive:corbeille001'), false, 'ni dossier ni corbeille');
    assert.equal(biblio.driveIndexe, true);
  });

  await t.test('vue d’ensemble : nombre par nature, en attente, récents, douze mois', async () => {
    const { vueEnsemble } = await a();
    assert.deepEqual(
      { devis: vueEnsemble.parNature.devis, contrat: vueEnsemble.parNature.contrat, facture: vueEnsemble.parNature.facture, tableau: vueEnsemble.parNature.tableau, rapport: vueEnsemble.parNature.rapport, media: vueEnsemble.parNature.media, document: vueEnsemble.parNature.document },
      { devis: 3, contrat: 2, facture: 1, tableau: 1, rapport: 1, media: 1, document: 1 },
    );
    assert.equal(vueEnsemble.total, 10);
    // Devis envoyé à Léa (demande ouverte) et acompte d'Emma ; ni le brouillon ni la demande perdue.
    assert.equal(vueEnsemble.enAttente, 2);
    assert.equal(vueEnsemble.parMois.length, 12);
    assert.equal(vueEnsemble.parMois.reduce((somme, m) => somme + m.nombre, 0), 9, 'la photo de janvier 2025 hors des douze mois');
  });

  await t.test('filtres : nature, origine, client, période, en attente, recherche sans accents ni casse', async () => {
    assert.deepEqual((await a({ nature: 'facture' })).elements.map((e) => e.cle), ['drive:facture000001']);
    assert.equal((await a({ origine: 'drive' })).elements.every((e) => e.origine === 'drive'), true);
    assert.deepEqual((await a({ client: String(lea.id) })).elements.map((e) => e.cle).sort(), [`devis:${brouillon.id}`, `devis:${envoye.id}`, 'drive:contrat000001'].sort());
    assert.equal((await a({ periode: '7j' })).elements.some((e) => e.cle === 'drive:photo0000001'), false);
    assert.deepEqual((await a({ attente: '1' })).elements.map((e) => e.cle).sort(), [`devis:${envoye.id}`, `devis:${signe.id}`].sort());
    assert.deepEqual((await a({ q: 'degustation' })).elements.map((e) => e.cle), ['drive:menu00000001'], 'trouvé dans le texte du document');
    assert.equal((await a({ q: 'LÉA' })).elements.some((e) => e.cle === 'drive:contrat000001'), true);
    assert.equal((await a({ q: 'novembre' })).elements.some((e) => e.nature === 'rapport'), true, 'texte du rapport');
    const total = (await a()).vueEnsemble.total;
    assert.equal((await a({ nature: 'facture' })).vueEnsemble.total, total, 'la vue d’ensemble ignore les filtres');
  });

  await t.test('isolation : chaque espace ne voit que ses documents', async () => {
    const b = await listerBibliotheque({ team: teamB }, filtre());
    assert.deepEqual(b.elements.map((e) => e.cle).sort(), [`devis:${devisB.id}`, 'drive:factureB0001'].sort());
    assert.equal(b.driveIndexe, false);
    assert.equal((await a({ q: 'studio' })).elements.length, 0, 'jamais un fichier d’un autre espace');
    assert.equal((await a({ client: String(paul.id) })).elements.length, 0, 'ni par le client d’un autre espace');
    assert.equal((await listerBibliotheque({ team: teamB }, filtre({ q: 'degustation' }))).elements.length, 0);
  });

  await t.test('paramètres invalides : valeurs par défaut, jamais d’erreur', () => {
    assert.deepEqual(filtre({ nature: 'x', origine: 'y', client: 'abc', periode: 'demain', q: 'z'.repeat(300), attente: 'oui' }),
      { q: '', nature: null, origine: null, client: null, periode: 'tout', attente: false });
  });
});
