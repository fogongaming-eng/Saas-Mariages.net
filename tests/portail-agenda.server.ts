/**
 * Agenda dans la nouvelle interface (refonte du 12 déc. 2026) : mariages et dates bloquées de l'équipe seulement, conflits
 * de date, date bloquée enregistrée dans Aumatly (sans doublon) puis libérée, rendez-vous refusé sans Google Agenda,
 * saisies invalides refusées. Base réelle (PGlite) ; sans Google, rien ne part chez Google.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { eq } from 'drizzle-orm';
import * as schema from '@/lib/db/schema';
import {
  creerEvenement, debloquerDate, lireAgenda, modificationGoogleSchema, modifierEvenementGoogle, nouvelEvenementSchema, supprimerEvenementGoogle,
} from '@/lib/portail/agenda';

test('agenda du portail : mois, conflits, dates bloquées, événements Google', async (t) => {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  (globalThis as typeof globalThis & { __db?: unknown }).__db = database;
  t.after(async () => { await client.close(); });

  const [teamA, teamB] = await database.insert(schema.teams).values([{ name: 'Traiteur A' }, { name: 'Studio B' }]).returning();
  assert.ok(teamA && teamB);
  const [lea, paul] = await database.insert(schema.leads).values([
    { teamId: teamA.id, coupleName: 'Léa & Thomas', source: 'manuel', weddingDate: '2027-06-12', location: 'Annecy' },
    { teamId: teamA.id, coupleName: 'Paul & Inès', source: 'manuel', weddingDate: '2027-06-12' },
    { teamId: teamB.id, coupleName: 'Chez B', source: 'manuel', weddingDate: '2027-06-12' },
    { teamId: teamA.id, coupleName: 'Hors du mois', source: 'manuel', weddingDate: '2027-09-04' },
  ]).returning();
  assert.ok(lea && paul);
  const a = { team: teamA };
  const b = { team: teamB };

  await t.test('mois : mariages de l’équipe seulement, conflit de date signalé, sans Google aucun compte', async () => {
    const agenda = await lireAgenda(a, '2027-06');
    assert.equal(agenda.mois, '2027-06');
    assert.equal(agenda.debut <= '2027-06-01' && agenda.fin >= '2027-06-30', true, 'toute la grille du mois');
    assert.deepEqual(agenda.comptes, []);
    const mariages = agenda.evenements.filter((e) => e.type === 'mariage');
    assert.deepEqual(mariages.map((e) => e.titre).sort(), ['Léa & Thomas', 'Paul & Inès']);
    assert.equal(mariages.every((e) => e.type === 'mariage' && e.conflit), true, 'deux mariages le même jour : conflit');
    assert.equal((await lireAgenda(a, 'n’importe quoi')).mois.length, 7, 'mois invalide : le mois en cours');
  });

  await t.test('date bloquée : enregistrée sans doublon, les demandes du jour en conflit, puis libérée', async () => {
    const entree = nouvelEvenementSchema.parse({ titre: 'Congés', type: 'bloquee', jour: '2027-06-12', cle: randomUUID() });
    assert.equal((await creerEvenement(a, entree)).ok, true);
    assert.equal((await creerEvenement(a, { ...entree, cle: randomUUID() })).ok, true, 'déjà bloquée : sans erreur ni doublon');
    const bloquees = await database.select().from(schema.blockedDates).where(eq(schema.blockedDates.teamId, teamA.id));
    assert.equal(bloquees.length, 1);
    const [demandeLea] = await database.select().from(schema.leads).where(eq(schema.leads.id, lea.id));
    assert.equal(demandeLea?.dateConflict, true);
    const agenda = await lireAgenda(a, '2027-06');
    assert.ok(agenda.evenements.some((e) => e.type === 'bloquee' && e.titre === 'Congés'));
    assert.equal((await lireAgenda(b, '2027-06')).evenements.some((e) => e.type === 'bloquee'), false, 'pas chez B');

    const autreEquipe = await debloquerDate(b, bloquees[0]!.id);
    assert.equal(!autreEquipe.ok && autreEquipe.statut, 404);
    assert.equal((await debloquerDate(a, bloquees[0]!.id)).ok, true);
    const [libre] = await database.select().from(schema.leads).where(eq(schema.leads.id, lea.id));
    assert.equal(libre?.dateConflict, false);
  });

  await t.test('rendez-vous et événements Google : refusés proprement sans Google Agenda ; saisies invalides refusées', async () => {
    const rdv = await creerEvenement(a, nouvelEvenementSchema.parse({ titre: 'Dégustation', type: 'rdv', jour: '2027-05-03', debut: '14:00', fin: '15:00', cle: randomUUID() }));
    assert.equal(!rdv.ok && rdv.statut, 400);
    assert.match(!rdv.ok ? rdv.erreur : '', /Reliez Google Agenda/);
    assert.equal(nouvelEvenementSchema.safeParse({ titre: 'X', type: 'rdv', jour: '2027-05-03', debut: '14:00', cle: randomUUID() }).success, false, 'début sans fin');
    assert.equal(nouvelEvenementSchema.safeParse({ titre: 'X', type: 'rdv', jour: '2027-05-03', debut: '15:00', fin: '14:00', cle: randomUUID() }).success, false, 'fin avant le début');
    assert.equal(nouvelEvenementSchema.safeParse({ titre: 'X', type: 'rdv', jour: '2027-05-03', cle: 'pas-une-cle' }).success, false, 'clé d’idempotence obligatoire');
    const modification = await modifierEvenementGoogle(a, modificationGoogleSchema.parse({ compteId: 1, evenementId: 'abc', titre: 'Essai', jour: '2027-05-03' }));
    assert.equal(!modification.ok && modification.statut, 400, 'compte Google d’un autre espace ou absent : refusé');
    assert.equal((await supprimerEvenementGoogle(a, { compteId: 1, evenementId: 'abc' })).ok, false);
  });
});
