import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { eq } from 'drizzle-orm';
import * as schema from '@/lib/db/schema';
import { changerStatut, ficheDemande, filtreDemandesSchema, listerDemandes } from '@/lib/portail/demandes';
import { donneesAccueil } from '@/lib/portail/accueil';
import { sessionPortail } from '@/lib/portail/session';
import { cleTranche, execution, periodeSchema, supervision, tranches } from '@/lib/portail/supervision';
import { compterNonLues, etatConversation, listerConversations, marquerVue } from '@/lib/portail/conversations';
import { periodeStatsSchema, statistiques } from '@/lib/portail/statistiques';
import { planForTeam } from '@/lib/plans';
import { origineRetourPortail, portailOrigins } from '@/lib/network';

test('origines du portail : seulement des adresses http(s) complètes, sans chemin', () => {
  assert.deepEqual(portailOrigins({}), []);
  assert.deepEqual(portailOrigins({ AUMATLY_PORTAIL_ORIGINE: 'http://localhost:8080/' }), ['http://localhost:8080']);
  assert.deepEqual(
    portailOrigins({ AUMATLY_PORTAIL_ORIGINE: 'http://localhost:8080, https://app.aumatly.fr ,javascript:alert(1),http://x.fr/chemin' }),
    ['http://localhost:8080', 'https://app.aumatly.fr'],
  );
  assert.deepEqual(portailOrigins({ AUMATLY_PORTAIL_UNIFIE: '1' }), ['http://localhost:8080'], 'portail unifié : adresse locale par défaut');
  assert.deepEqual(portailOrigins({ AUMATLY_PORTAIL_UNIFIE: '1', AUMATLY_PORTAIL_WEB_PORT: '8090' }), ['http://localhost:8090']);
  assert.deepEqual(portailOrigins({ AUMATLY_PORTAIL_UNIFIE: '0' }), []);
});

test('retour après « Continuer avec Google » : vers la porte d’entrée du portail, jamais vers une autre adresse', () => {
  const unifie = { AUMATLY_PORTAIL_UNIFIE: '1' };
  // Passé par la porte (elle pose x-forwarded-host) : retour au portail.
  assert.equal(origineRetourPortail({ forwardedHost: 'localhost:8080', forwardedProto: 'http' }, unifie), 'http://localhost:8080');
  // Lien ouvert directement sur Next.js depuis une page du portail : l'en-tête Referer suffit.
  assert.equal(origineRetourPortail({ forwardedHost: 'localhost:3000', referer: 'http://localhost:8080/connexion' }, unifie), 'http://localhost:8080');
  // Ancienne interface : pas de retour au portail.
  assert.equal(origineRetourPortail({ forwardedHost: 'localhost:3000', referer: 'http://localhost:3000/connexion' }, unifie), null);
  // Adresses étrangères, invalides ou absentes : rien (pas de redirection ouverte).
  assert.equal(origineRetourPortail({ forwardedHost: 'evil.example', referer: 'https://evil.example/localhost:8080' }, unifie), null);
  assert.equal(origineRetourPortail({ referer: 'javascript:alert(1)' }, unifie), null);
  assert.equal(origineRetourPortail({ referer: 'pas une adresse' }, unifie), null);
  assert.equal(origineRetourPortail({}, unifie), null);
  // Sans portail unifié, rien ne change : connexion terminée sur l'ancienne interface.
  assert.equal(origineRetourPortail({ forwardedHost: 'localhost:8080', referer: 'http://localhost:8080/connexion' }, {}), null);
  // Portail publié (adresse déclarée en https) : le protocole posé par la porte compte.
  const publie = { AUMATLY_PORTAIL_ORIGINE: 'https://app.aumatly.fr' };
  assert.equal(origineRetourPortail({ forwardedHost: 'app.aumatly.fr', forwardedProto: 'https' }, publie), 'https://app.aumatly.fr');
  assert.equal(origineRetourPortail({ forwardedHost: 'app.aumatly.fr', forwardedProto: 'http' }, publie), null);
});

// API du portail unifié : la base est réelle (PGlite). Chaque lecture et chaque modification restent dans l'espace
// du prestataire connecté (Constitution, art. 6) ; le statut change par le service métier.
test('portail : demandes, fiche, statut et accueil, chaque prestataire chez soi', async (t) => {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  (globalThis as typeof globalThis & { __db?: unknown }).__db = database;
  t.after(async () => { await client.close(); });

  const [teamA, teamB] = await database.insert(schema.teams).values([{ name: 'Studio A' }, { name: 'Traiteur B' }]).returning();
  const [camille, bruno] = await database.insert(schema.users).values([
    { email: 'camille@studio-a.fr', name: 'Camille Martin', passwordHash: 'x' },
    { email: 'bruno@traiteur-b.fr', name: 'Bruno', passwordHash: 'x' },
  ]).returning();
  assert.ok(teamA && teamB && camille && bruno);
  await database.insert(schema.teamMembers).values([
    { teamId: teamA.id, userId: camille.id, role: 'owner' },
    { teamId: teamB.id, userId: bruno.id, role: 'owner' },
  ]);
  const ilYa = (jours: number) => new Date(Date.now() - jours * 86_400_000);
  const demandesA = await database.insert(schema.leads).values([
    { teamId: teamA.id, coupleName: 'Léa et Hugo', email: 'lea@exemple.fr', weddingDate: '2027-06-12', location: 'Lyon', status: 'nouveau', createdAt: ilYa(2) },
    { teamId: teamA.id, coupleName: 'Inès et Tom', location: 'Annecy', status: 'repondu', createdAt: ilYa(5), firstResponseAt: ilYa(4) },
    { teamId: teamA.id, coupleName: 'Sarah et Malik', location: 'Lyon', status: 'gagne', signedAmount: 2400, createdAt: ilYa(20), firstResponseAt: ilYa(19) },
    { teamId: teamA.id, coupleName: 'Julie et Paul', status: 'perdu', createdAt: ilYa(40) },
  ]).returning();
  const [demandeB] = await database.insert(schema.leads).values([{ teamId: teamB.id, coupleName: 'Couple B', location: 'Lyon', status: 'nouveau' }]).returning();
  assert.ok(demandeB && demandesA[0]);
  await database.insert(schema.leadMessages).values([
    { teamId: teamA.id, leadId: demandesA[0].id, kind: 'received', subject: 'Notre mariage', body: 'Bonjour, êtes-vous libres ?' },
    { teamId: teamA.id, leadId: demandesA[0].id, kind: 'draft', subject: 'Re: Notre mariage', body: 'Bonjour Léa…', aiGenerated: true },
  ]);
  const contexte = async (teamId: number, userId: number) => {
    const team = (await database.select().from(schema.teams).where(eq(schema.teams.id, teamId)))[0]!;
    const user = (await database.select().from(schema.users).where(eq(schema.users.id, userId)))[0]!;
    return { user, team, role: 'owner', plan: planForTeam(team) };
  };

  await t.test('la liste ne montre que les demandes de l’espace, avec les compteurs par statut', async () => {
    const liste = await listerDemandes(teamA.id, filtreDemandesSchema.parse({}));
    assert.deepEqual(liste.demandes.map((demande) => demande.coupleName), ['Léa et Hugo', 'Inès et Tom', 'Sarah et Malik', 'Julie et Paul']);
    assert.equal(liste.tous, 4);
    assert.deepEqual(liste.compteurs, { nouveau: 1, repondu: 1, rdv: 0, devis: 0, gagne: 1, perdu: 1 });
    assert.equal(liste.demandes.some((demande) => demande.id === demandeB.id), false);
    assert.equal(liste.demandes[0]?.dateLabel, '12 juin 2027');
  });

  await t.test('filtre par statut, recherche et paramètres invalides', async () => {
    const lyon = await listerDemandes(teamA.id, filtreDemandesSchema.parse({ q: 'lyon' }));
    assert.deepEqual(lyon.demandes.map((demande) => demande.coupleName), ['Léa et Hugo', 'Sarah et Malik'], 'Couple B (autre espace, à Lyon) absent');
    const gagnees = await listerDemandes(teamA.id, filtreDemandesSchema.parse({ statut: 'gagne' }));
    assert.deepEqual(gagnees.demandes.map((demande) => demande.coupleName), ['Sarah et Malik']);
    const invalide = filtreDemandesSchema.parse({ statut: 'n’importe quoi', page: '-3', q: '   ' });
    assert.deepEqual(invalide, { statut: null, q: null, page: 1 });
  });

  await t.test('la fiche sépare le brouillon de la conversation ; celle d’un autre espace est introuvable', async () => {
    const fiche = await ficheDemande(teamA.id, demandesA[0]!.id);
    assert.ok(fiche);
    assert.equal(fiche.brouillon?.body, 'Bonjour Léa…');
    assert.deepEqual(fiche.conversation.map((message) => message.kind), ['received']);
    // Plus de renvoi vers l'ancienne fiche : les outils d'écriture sont dans la fiche (refonte du 8 déc. 2026).
    assert.equal('ancienneFiche' in fiche, false);
    assert.equal(fiche.outils.modeSuivant, 'reponse');
    assert.deepEqual(fiche.outils.canaux, { mariages: Boolean(demandesA[0]!.sourceUrl), email: false, messagerie: Boolean(demandesA[0]!.email) });
    assert.ok(Array.isArray(fiche.outils.modeles) && Array.isArray(fiche.outils.catalogue));
    assert.equal(await ficheDemande(teamA.id, demandeB.id), null);
    assert.equal(await ficheDemande(teamB.id, demandesA[0]!.id), null);
  });

  await t.test('le statut change par le service métier, jamais dans un autre espace', async () => {
    const fiche = await changerStatut(await contexte(teamA.id, camille.id), demandesA[0]!.id, { statut: 'repondu' });
    assert.equal(fiche?.demande.status, 'repondu');
    assert.ok(fiche?.demande.nextFollowUpAt, 'une relance est programmée par le service, comme dans l’ancienne fiche');
    assert.equal(await changerStatut(await contexte(teamA.id, camille.id), demandeB.id, { statut: 'perdu' }), null);
    const [intacte] = await database.select().from(schema.leads).where(eq(schema.leads.id, demandeB.id));
    assert.equal(intacte?.status, 'nouveau', 'la demande de l’autre prestataire n’a pas bougé');
    const signee = await changerStatut(await contexte(teamA.id, camille.id), demandesA[1]!.id, { statut: 'gagne', montantSigne: 1800 });
    assert.equal(signee?.demande.signedAmount, 1800);
  });

  await t.test('l’accueil compte les chiffres de l’espace seulement', async () => {
    const accueil = await donneesAccueil(await contexte(teamA.id, camille.id));
    assert.equal(accueil.vue, 'tableau');
    if (accueil.vue !== 'tableau') return;
    assert.equal(accueil.chiffres.nouvelles, 0, 'Léa et Hugo est passée en « répondu »');
    assert.equal(accueil.chiffres.signeCetteAnnee >= 1800, true);
    assert.equal(accueil.chiffres.tauxSignature, 67, '2 signées sur 3 closes');
    assert.equal(accueil.pipeline.length, 4);
    assert.ok(accueil.pipeline.every((ligne) => ligne.id !== demandeB.id));
    assert.ok(accueil.aFaire.items.every((item) => !item.href.startsWith('/dashboard/demandes/')), 'liens vers les fiches convertis vers le portail');
    const accueilB = await donneesAccueil(await contexte(teamB.id, bruno.id));
    assert.equal(accueilB.vue, 'tableau');
    if (accueilB.vue === 'tableau') assert.deepEqual(accueilB.aFaire.items.map((item) => item.title), ['Répondre à Couple B']);
  });

  await t.test('un espace neuf a la mise en route, pas des chiffres vides', async () => {
    const [teamC] = await database.insert(schema.teams).values([{ name: 'Fleuriste C' }]).returning();
    const [chloe] = await database.insert(schema.users).values([{ email: 'chloe@c.fr', name: 'Chloé', passwordHash: 'x' }]).returning();
    await database.insert(schema.teamMembers).values([{ teamId: teamC!.id, userId: chloe!.id, role: 'owner' }]);
    const accueil = await donneesAccueil(await contexte(teamC!.id, chloe!.id));
    assert.equal(accueil.vue, 'mise-en-route');
    if (accueil.vue === 'mise-en-route') assert.deepEqual(accueil.miseEnRoute, { google: false, profil: null, premierEmail: false });
  });

  await t.test('la session donne les compteurs du menu de l’espace, et le fondateur selon ADMIN_EMAILS', async () => {
    const avant = process.env.ADMIN_EMAILS;
    process.env.ADMIN_EMAILS = 'bruno@traiteur-b.fr';
    t.after(() => { process.env.ADMIN_EMAILS = avant; });
    const sessionA = await sessionPortail(await contexte(teamA.id, camille.id));
    assert.equal(sessionA.utilisateur.email, 'camille@studio-a.fr');
    assert.equal(sessionA.fondateur, false);
    assert.equal(sessionA.compteurs.newLeads, 0);
    const sessionB = await sessionPortail(await contexte(teamB.id, bruno.id));
    assert.equal(sessionB.fondateur, true);
    assert.equal(sessionB.compteurs.newLeads, 1);
  });
});

// Supervision des agents : ce que les agents ont fait pour l'espace, et rien d'un autre espace (CONSTITUTION, art. 6).
test('portail : supervision des agents, chaque espace chez soi', async (t) => {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  (globalThis as typeof globalThis & { __db?: unknown }).__db = database;
  t.after(async () => { await client.close(); });

  const [teamA, teamB] = await database.insert(schema.teams).values([{ name: 'Studio A' }, { name: 'Traiteur B' }]).returning();
  assert.ok(teamA && teamB);
  const [redaction, tri] = await database.insert(schema.agents)
    .values([{ name: 'redaction', role: 'Rédige les réponses.' }, { name: 'tri', role: 'Classe les e-mails.', killSwitch: true }]).returning();
  assert.ok(redaction && tri);
  const maintenant = new Date('2026-12-07T15:30:00Z');
  const il = (heures: number) => new Date(maintenant.getTime() - heures * 3_600_000);
  const execution1 = { agentId: redaction.id, teamId: teamA.id, promptVersion: 3, trigger: 'lead_received', status: 'succeeded' as const };
  const runs = await database.insert(schema.agentRuns).values([
    { ...execution1, idempotencyKey: 'a1', entityType: 'lead', entityId: 7, costCents: 2, tokens: 900, startedAt: il(2), finishedAt: new Date(il(2).getTime() + 4_000) },
    { ...execution1, idempotencyKey: 'a2', status: 'escalated', costCents: 3, tokens: 1200, startedAt: il(30), finishedAt: new Date(il(30).getTime() + 6_000) },
    { ...execution1, idempotencyKey: 'a3', agentId: tri.id, trigger: 'email_received', status: 'failed', error: 'Modèle indisponible', startedAt: il(50), finishedAt: il(50) },
    { ...execution1, idempotencyKey: 'a4', startedAt: il(24 * 10) },
    { ...execution1, idempotencyKey: 'b1', teamId: teamB.id, costCents: 99, startedAt: il(1) },
  ]).returning();
  const [runA, , , , runB] = runs;
  assert.ok(runA && runB);
  await database.insert(schema.agentSteps).values([
    { runId: runA.id, seq: 2, type: 'guardrail_check', name: 'controle_brouillon', output: [], latencyMs: 3 },
    { runId: runA.id, seq: 1, type: 'llm_call', name: 'brouillon', model: 'claude-haiku', tokens: 900, costCents: 2, latencyMs: 3800, input: { consignes: 'x'.repeat(2000) } },
  ]);
  await database.insert(schema.escalations).values([
    { teamId: teamA.id, agentId: redaction.id, runId: runs[1]!.id, reasonCode: 'client_mecontent', entityType: 'lead', entityId: 7 },
    { teamId: teamA.id, agentId: redaction.id, reasonCode: 'client_mecontent', status: 'resolved' },
    { teamId: teamB.id, agentId: redaction.id, reasonCode: 'client_mecontent' },
  ]);

  await t.test('les chiffres, la courbe et les agents ne comptent que l’espace et la période', async () => {
    const vue = await supervision(teamA.id, '7d', maintenant);
    assert.equal(vue.resume.executions, 3, 'la 4e exécution date de 10 jours, celle de B ne compte pas');
    assert.deepEqual([vue.resume.reussies, vue.resume.escaladees, vue.resume.echecs], [1, 1, 1]);
    assert.equal(vue.resume.costCents, 5);
    assert.equal(vue.resume.dureeMoyenneMs, Math.round((4_000 + 6_000 + 0) / 3));
    assert.equal(vue.resume.aVerifier, 1, 'seule l’escalade ouverte de l’espace');
    assert.equal(vue.granularite, 'daily');
    assert.equal(vue.tranches.length, 8, '7 jours glissants : 8 dates de calendrier');
    assert.equal(vue.tranches.at(-1)?.date, '2026-12-07');
    assert.deepEqual(vue.tranches.at(-1)?.models, { redaction: 1 });
    assert.equal(vue.tranches.reduce((total, tranche) => total + Object.values(tranche.models).reduce((a, b) => a + b, 0), 0), 3);
    const fiche = (nom: string) => vue.agents.find((agent) => agent.nom === nom);
    assert.equal(fiche('redaction')?.executions, 2);
    assert.equal(fiche('redaction')?.libelle, 'Rédaction');
    assert.equal(fiche('tri')?.arretUrgence, true);
    assert.equal(fiche('tri')?.actif, false);
    assert.equal(fiche('assistance')?.executions, 0, 'un agent connu sans exécution reste listé');
    assert.deepEqual(vue.executions.map((ligne) => ligne.statut), ['succeeded', 'escalated', 'failed']);
    assert.equal(vue.executions[2]?.erreur, 'Modèle indisponible');
    assert.equal(vue.aVerifier[0]?.motif, 'Client mécontent');
  });

  await t.test('sur 24 h, la courbe est horaire, à l’heure de Paris', async () => {
    const vue = await supervision(teamA.id, '24h', maintenant);
    assert.equal(vue.granularite, 'hourly');
    assert.equal(vue.resume.executions, 1);
    assert.equal(cleTranche(il(2), true), '2026-12-07 14:00', '13 h 30 UTC = 14 h 30 à Paris en décembre');
    assert.ok(vue.tranches.some((tranche) => tranche.date === '2026-12-07 14:00' && tranche.models.redaction === 1));
    assert.equal(tranches(il(24), maintenant, true).length, 25);
  });

  await t.test('le détail d’une exécution donne ses étapes dans l’ordre ; celle d’un autre espace est introuvable', async () => {
    assert.equal(await execution(teamA.id, runB.id), null);
    const detail = await execution(teamA.id, runA.id);
    assert.ok(detail);
    assert.deepEqual(detail.etapes.map((etape) => etape.nom), ['brouillon', 'controle_brouillon']);
    assert.equal(detail.dureeMs, 4_000);
    assert.ok((detail.etapes[0]?.entree?.length ?? 0) <= 1_501, 'les longues entrées sont coupées');
  });

  await t.test('une période inconnue revient à 7 jours', () => {
    assert.equal(periodeSchema.parse('1an'), '7d');
    assert.equal(periodeSchema.parse(undefined), '7d');
    assert.equal(periodeSchema.parse('30d'), '30d');
  });
});

// Conversations (pastille, aperçu, « à répondre »), fiche enrichie (devis, pièces jointes, tâches) et statistiques.
test('portail : conversations, fiche enrichie et statistiques, chaque espace chez soi', async (t) => {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  (globalThis as typeof globalThis & { __db?: unknown }).__db = database;
  t.after(async () => { await client.close(); });

  const [teamA, teamB] = await database.insert(schema.teams).values([{ name: 'Studio A' }, { name: 'Traiteur B' }]).returning();
  assert.ok(teamA && teamB);
  const maintenant = new Date('2026-12-07T15:00:00Z');
  const il = (heures: number) => new Date(maintenant.getTime() - heures * 3_600_000);
  const [lea, ines, chloe, autre] = await database.insert(schema.leads).values([
    { teamId: teamA.id, coupleName: 'Léa & Thomas', source: 'mariages_net', status: 'repondu', message: 'Bonjour, êtes-vous libres ?', sourceUrl: 'https://www.mariages.net/conversation/1', createdAt: il(48), updatedAt: il(48), firstResponseAt: il(46), lastContactAt: il(2), lastViewedAt: il(10) },
    { teamId: teamA.id, coupleName: 'Inès & Karim', source: 'email', status: 'nouveau', message: 'Demande de devis', createdAt: il(5), updatedAt: il(5), lastViewedAt: null },
    { teamId: teamA.id, coupleName: 'Chloé & Marc', source: 'email', status: 'gagne', signedAmount: 2400, message: 'Merci', createdAt: il(24 * 20), updatedAt: il(24 * 3), firstResponseAt: il(24 * 20 - 3), lastViewedAt: il(1) },
    { teamId: teamB.id, coupleName: 'Autre espace', source: 'email', status: 'nouveau', createdAt: il(3), updatedAt: il(3) },
  ]).returning();
  assert.ok(lea && ines && chloe && autre);
  await database.insert(schema.leadMessages).values([
    { teamId: teamA.id, leadId: lea.id, kind: 'sent', body: 'Oui, nous sommes libres le 14 juin.', createdAt: il(46) },
    { teamId: teamA.id, leadId: lea.id, kind: 'received', body: 'Super, pouvez-vous nous envoyer un devis ?', externalId: 'gmail-42', createdAt: il(2) },
    { teamId: teamA.id, leadId: lea.id, kind: 'draft', body: 'Brouillon', createdAt: il(1) },
  ]);
  const [boite] = await database.insert(schema.destinations).values({ teamId: teamA.id, kind: 'google', label: 'Gmail', config: { email: 'studio@exemple.fr' } }).returning();
  await database.insert(schema.mailItems).values({ teamId: teamA.id, destinationId: boite?.id, gmailId: 'gmail-42', subject: 'Re: mariage', body: '…', attachments: ['plan-salle.pdf'], category: 'demande', decidedBy: 'regle', leadId: lea.id, createdAt: il(2) });
  await database.insert(schema.quotes).values({ teamId: teamA.id, leadId: lea.id, lines: [{ priceItemId: 1, name: 'Reportage photo', unit: 'forfait', quantity: 1, unitPriceCents: 200000, vatRate: 20 }], subtotalCents: 200000, taxCents: 40000, totalCents: 240000, validUntil: '2027-01-07', status: 'ENVOYÉ', createdAt: il(1) });
  await database.insert(schema.workTasks).values({ teamId: teamA.id, leadId: lea.id, title: 'Préparer le devis', status: 'a_faire' });

  await t.test('pastille et « à répondre » viennent des messages enregistrés', async () => {
    const liste = await listerConversations(teamA.id);
    assert.deepEqual(liste.map((c) => c.coupleName), ['Léa & Thomas', 'Inès & Karim', 'Chloé & Marc'], 'tri par dernier message ; rien de l’autre espace');
    const [premiere, deuxieme, troisieme] = liste;
    assert.equal(premiere?.nonLu, true, 'le client a écrit après la dernière ouverture');
    assert.equal(premiere?.aRepondre, true, 'le client a écrit en dernier');
    assert.equal(premiere?.dernier.apercu, 'Super, pouvez-vous nous envoyer un devis ?');
    assert.equal(premiere?.dernier.de, 'client');
    assert.equal(deuxieme?.nonLu, true, 'jamais ouverte');
    assert.equal(deuxieme?.aRepondre, true, 'demande encore nouvelle, sans message reçu enregistré');
    assert.equal(deuxieme?.dernier.apercu, 'Demande de devis', 'la demande initiale sert d’aperçu');
    assert.equal(troisieme?.aRepondre, false, 'dossier clos');
    assert.equal(await compterNonLues(teamA.id), 2);
    const repondu = etatConversation({ ...ines, status: 'repondu' }, []);
    assert.equal(repondu.aRepondre, false, 'passée en « Répondu » à la main : rien n’attend');
  });

  await t.test('ouvrir la conversation éteint la pastille, pas celle d’un autre espace', async () => {
    assert.equal(await marquerVue(teamB.id, lea.id), false);
    assert.equal(await marquerVue(teamA.id, lea.id, maintenant), true);
    const [premiere] = await listerConversations(teamA.id);
    assert.equal(premiere?.nonLu, false);
    assert.equal(premiere?.aRepondre, true, 'lue n’est pas répondue');
    assert.equal(await compterNonLues(teamA.id), 1);
    const liste = await listerDemandes(teamA.id, filtreDemandesSchema.parse({}));
    assert.deepEqual(Object.fromEntries(liste.demandes.map((d) => [d.coupleName, d.nonLu])), { 'Léa & Thomas': false, 'Inès & Karim': true, 'Chloé & Marc': false }, 'la liste des demandes suit la même pastille');
  });

  await t.test('la fiche donne devis détaillés, pièces jointes réelles et tâches liées', async () => {
    const fiche = await ficheDemande(teamA.id, lea.id);
    assert.ok(fiche);
    assert.deepEqual(fiche.conversation.map((m) => m.kind), ['sent', 'received'], 'le brouillon reste à part');
    assert.deepEqual(fiche.conversation[1]?.pieces, ['plan-salle.pdf'], 'pièce jointe rattachée au bon message');
    assert.equal(fiche.documents[0]?.nom, 'plan-salle.pdf');
    const gmail = 'https://mail.google.com/mail/?authuser=studio%40exemple.fr#all/gmail-42';
    assert.equal(fiche.documents[0]?.lien, gmail, 'la pièce jointe s’ouvre dans la bonne boîte Gmail');
    assert.equal(fiche.conversation[1]?.lienGmail, gmail);
    assert.equal(fiche.conversation[0]?.lienGmail, null, 'message envoyé sans e-mail Gmail rattaché');
    assert.equal(fiche.devis[0]?.lignes[0]?.nom, 'Reportage photo');
    assert.equal(fiche.devis[0]?.totalCents, 240000);
    assert.equal(fiche.devis[0]?.pdf, `/api/quotes/${fiche.devis[0]?.id}/pdf`);
    assert.equal(fiche.taches[0]?.title, 'Préparer le devis');
    assert.equal(fiche.taches[0]?.lien, `/taches?portee=equipe&tache=${fiche.taches[0]?.id}`);
    assert.equal(fiche.source.lien, 'https://www.mariages.net/conversation/1');
    assert.equal(await ficheDemande(teamB.id, lea.id), null);
  });

  await t.test('statistiques : période, comparaison, sources, signatures', async () => {
    const stats = await statistiques(teamA.id, '30d', maintenant);
    assert.equal(stats.indicateurs.demandes, 3, '3 demandes reçues sur 30 jours, aucune de l’autre espace');
    assert.equal(stats.indicateurs.signees, 1);
    assert.equal(stats.indicateurs.signeEuros, 2400);
    assert.equal(stats.indicateurs.tauxSignature, 100);
    assert.equal(stats.indicateurs.devisEnvoyes, 1);
    assert.equal(stats.indicateurs.devisEnvoyesCents, 240000);
    assert.equal(stats.indicateurs.delaiMoyenHeures, 2.5, 'moyenne de 2 h et 3 h');
    assert.equal(stats.demandesParJour.length, 31);
    assert.equal(stats.demandesParJour.reduce((n, jour) => n + Object.values(jour.models).reduce((a, b) => a + b, 0), 0), 3);
    assert.deepEqual(stats.parSource.map((s) => [s.source, s.demandes]), [['email', 2], ['mariages_net', 1]]);
    assert.deepEqual(stats.parStatut.map((s) => s.statut), ['nouveau', 'repondu', 'gagne'], 'ordre du parcours');
    const semaine = await statistiques(teamA.id, '7d', maintenant);
    assert.equal(semaine.indicateurs.demandes, 2);
    assert.equal(semaine.precedent.demandes, 0);
    assert.equal(periodeStatsSchema.parse('12m'), '30d');
  });

  await t.test('une nouvelle réponse du client rallume la pastille, partout', async () => {
    // Lue à « maintenant » plus haut ; le client répond une minute après.
    await database.insert(schema.leadMessages).values({ teamId: teamA.id, leadId: lea.id, kind: 'received', body: 'Et pour le brunch ?', createdAt: new Date(maintenant.getTime() + 60_000) });
    const [premiere] = await listerConversations(teamA.id);
    assert.equal(premiere?.nonLu, true);
    assert.equal(await compterNonLues(teamA.id), 2, 'Léa (nouvelle réponse) et Inès (jamais ouverte)');
    const liste = await listerDemandes(teamA.id, filtreDemandesSchema.parse({}));
    assert.equal(liste.demandes.find((d) => d.id === lea.id)?.nonLu, true, 'la liste suit (sous-requête sur la bonne demande)');
    assert.equal(liste.demandes.find((d) => d.id === chloe.id)?.nonLu, false, 'les autres demandes restent lues');
    assert.equal(await marquerVue(teamA.id, lea.id), true, 'ouverte à l’heure de la base');
    assert.equal(await compterNonLues(teamA.id), 1);
  });
});
