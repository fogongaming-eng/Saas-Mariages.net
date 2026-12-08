/**
 * E-mails dans la nouvelle interface (refonte du 8 déc. 2026) : liste triée et ses filtres, contenu relu dans Gmail,
 * requalification (« Demandes » crée la fiche une seule fois), actualisation du tri. Base réelle (PGlite) ; chaque
 * espace ne voit et ne requalifie que ses e-mails.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { eq } from 'drizzle-orm';
import * as schema from '@/lib/db/schema';
import { actualiserEmails, filtreEmailsSchema, lireEmail, listerEmails, requalifierEmail } from '@/lib/portail/emails';

test('e-mails du portail : liste, filtres, contenu, requalification, chacun chez soi', async (t) => {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  (globalThis as typeof globalThis & { __db?: unknown }).__db = database;
  t.after(async () => { await client.close(); });

  const [teamA, teamB] = await database.insert(schema.teams).values([{ name: 'Traiteur A' }, { name: 'Studio B' }]).returning();
  assert.ok(teamA && teamB);
  const hier = new Date(Date.now() - 86_400_000);
  const maintenant = new Date();
  const [demande, pub, aVerifier] = await database.insert(schema.mailItems).values([
    { teamId: teamA.id, gmailId: 'g-1', sender: 'Léa <lea@exemple.fr>', subject: 'Demande de devis pour notre mariage', category: 'demande', decidedBy: 'regle', labeled: true, receivedAt: maintenant },
    { teamId: teamA.id, gmailId: 'g-2', sender: 'promo@boutique.fr', subject: 'Soldes de décembre', category: 'publicite', decidedBy: 'ia', labeled: true, receivedAt: hier },
    { teamId: teamA.id, gmailId: '', sender: 'compta@cabinet.fr', subject: 'Votre facture', category: 'autre', decidedBy: 'defaut', labeled: false, receivedAt: hier },
  ]).returning();
  const [emailB] = await database.insert(schema.mailItems).values({ teamId: teamB.id, gmailId: 'g-b', sender: 'x@b.fr', subject: 'Chez B', category: 'demande', decidedBy: 'regle', labeled: true }).returning();
  assert.ok(demande && pub && aVerifier && emailB);
  const tous = filtreEmailsSchema.parse({});

  await t.test('liste : compteurs par catégorie, tri, à vérifier, du plus récent au plus ancien', async () => {
    const liste = await listerEmails(teamA.id, tous);
    assert.equal(liste.total, 3);
    // Reçu le plus récent d'abord ; à heure égale, le dernier enregistré d'abord.
    assert.deepEqual(liste.emails.map((e) => e.id), [demande.id, aVerifier.id, pub.id]);
    assert.equal(liste.categories.find((c) => c.cle === 'demande')?.nombre, 1);
    assert.deepEqual(liste.decisions, { regle: 1, ia: 1, aVerifier: 1 });
    assert.equal(liste.connexion, null);
    // Activité : les 30 derniers jours, jours vides compris, aujourd'hui en dernier.
    assert.equal(liste.jours.length, 30);
    assert.equal(liste.jours.at(-1)?.jour, new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris' }).format(new Date()));
    assert.equal(liste.jours.reduce((somme, jour) => somme + jour.total, 0), 3);
  });

  await t.test('filtres : catégorie, recherche, à vérifier, mode de tri, jour, page', async () => {
    assert.deepEqual((await listerEmails(teamA.id, filtreEmailsSchema.parse({ categorie: 'publicite' }))).emails.map((e) => e.id), [pub.id]);
    assert.deepEqual((await listerEmails(teamA.id, filtreEmailsSchema.parse({ q: 'facture' }))).emails.map((e) => e.id), [aVerifier.id]);
    assert.deepEqual((await listerEmails(teamA.id, filtreEmailsSchema.parse({ verifier: true }))).emails.map((e) => e.id), [aVerifier.id]);
    assert.deepEqual((await listerEmails(teamA.id, filtreEmailsSchema.parse({ tri: 'ia' }))).emails.map((e) => e.id), [pub.id]);
    const jour = new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris' }).format(maintenant);
    assert.deepEqual((await listerEmails(teamA.id, filtreEmailsSchema.parse({ jour }))).emails.map((e) => e.id), [demande.id]);
    const page2 = await listerEmails(teamA.id, filtreEmailsSchema.parse({ page: 2 }));
    assert.equal(page2.emails.length, 0);
    assert.equal(page2.pages, 1);
    assert.equal(filtreEmailsSchema.parse({ categorie: 'inconnue', jour: 'hier', tri: 'x' }).categorie, null, 'valeurs inconnues ignorées');
  });

  await t.test('isolation : un autre espace ne voit ni ne lit les e-mails de A', async () => {
    const b = await listerEmails(teamB.id, tous);
    assert.deepEqual(b.emails.map((e) => e.id), [emailB.id]);
    const refus = await lireEmail({ team: teamB }, demande.id);
    assert.equal(!refus.ok && refus.statut, 404);
    const requalification = await requalifierEmail({ team: teamB }, demande.id, 'autre');
    assert.equal(!requalification.ok && requalification.statut, 404);
  });

  await t.test('contenu : la raison d’un texte manquant est dite (sans identifiant Gmail, sans Google relié)', async () => {
    const sansId = await lireEmail({ team: teamA }, aVerifier.id);
    assert.ok(sansId.ok);
    assert.equal(sansId.ok && sansId.email.texte, null);
    assert.equal(sansId.ok && /identifiant Gmail/.test(sansId.email.erreurTexte ?? ''), true);
    const sansGoogle = await lireEmail({ team: teamA }, demande.id);
    assert.equal(sansGoogle.ok && /connexion Google/.test(sansGoogle.email.erreurTexte ?? ''), true);
  });

  await t.test('requalification : « Demandes » crée la fiche une seule fois ; une autre catégorie ne crée rien', async () => {
    const premiere = await requalifierEmail({ team: teamA }, pub.id, 'demande');
    assert.ok(premiere.ok && premiere.demandeId);
    const demandeId = premiere.ok ? premiere.demandeId : null;
    const [lead] = await database.select().from(schema.leads).where(eq(schema.leads.id, demandeId!));
    assert.equal(lead?.teamId, teamA.id);
    const seconde = await requalifierEmail({ team: teamA }, pub.id, 'demande');
    assert.equal(seconde.ok && seconde.demandeId, demandeId);
    assert.equal((await database.select().from(schema.leads).where(eq(schema.leads.teamId, teamA.id))).length, 1);
    assert.deepEqual(await requalifierEmail({ team: teamA }, aVerifier.id, 'administratif'), { ok: true, demandeId: null });
    const [ligne] = await database.select().from(schema.mailItems).where(eq(schema.mailItems.id, aVerifier.id));
    assert.equal(ligne?.category, 'administratif');
  });

  await t.test('actualiser sans boîte Gmail reliée : message clair, rien de lancé', async () => {
    const lances: unknown[] = [];
    const message = await actualiserEmails({ team: teamA }, (tache) => lances.push(tache));
    assert.equal(message.tone, 'warning');
    assert.equal(lances.length, 0);
  });
});
