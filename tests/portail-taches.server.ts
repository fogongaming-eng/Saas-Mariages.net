/**
 * Tâches dans la nouvelle interface (refonte du 8 déc. 2026) : créer, lister (les miennes, l'équipe), détailler,
 * terminer, modifier, confier, commenter, supprimer et restaurer, par les services de production et leurs règles.
 * Base réelle (PGlite) ; chaque espace ne voit et ne touche que ses tâches.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { eq } from 'drizzle-orm';
import * as schema from '@/lib/db/schema';
import {
  ajouterRetour, creerTache, detailTache, filtreTachesSchema, listerTaches, modifierTache, nouvelleTacheSchema, supprimerTache,
} from '@/lib/portail/taches';

test('tâches du portail : chaque équipe chez soi, les règles de production respectées', async (t) => {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  (globalThis as typeof globalThis & { __db?: unknown }).__db = database;
  t.after(async () => { await client.close(); });

  const [teamA, teamB] = await database.insert(schema.teams).values([{ name: 'Traiteur A' }, { name: 'Studio B' }]).returning();
  const [camille, marc, nina, bruno] = await database.insert(schema.users).values([
    { email: 'camille@a.fr', name: 'Camille', passwordHash: 'x' },
    { email: 'marc@a.fr', name: 'Marc', passwordHash: 'x' },
    { email: 'nina@a.fr', name: 'Nina', passwordHash: 'x' },
    { email: 'bruno@b.fr', name: 'Bruno', passwordHash: 'x' },
  ]).returning();
  assert.ok(teamA && teamB && camille && marc && nina && bruno);
  await database.insert(schema.teamMembers).values([
    { teamId: teamA.id, userId: camille.id, role: 'owner' },
    { teamId: teamA.id, userId: marc.id, role: 'member' },
    { teamId: teamA.id, userId: nina.id, role: 'member' },
    { teamId: teamB.id, userId: bruno.id, role: 'owner' },
  ]);
  const proprietaire = { team: teamA, user: camille, role: 'owner' as const };
  const membre = { team: teamA, user: marc, role: 'member' as const };
  const autreMembre = { team: teamA, user: nina, role: 'member' as const };
  const ailleurs = { team: teamB, user: bruno, role: 'owner' as const };
  const [lea] = await database.insert(schema.leads).values({ teamId: teamA.id, coupleName: 'Léa et Hugo', weddingDate: '2027-06-12', status: 'gagne' }).returning();
  const [coupleB] = await database.insert(schema.leads).values({ teamId: teamB.id, coupleName: 'Couple B', status: 'nouveau' }).returning();
  assert.ok(lea && coupleB);
  let tacheId = 0;

  await t.test('créer une tâche confiée à un membre, liée à un client ; échéance par défaut : le jour de l’événement', async () => {
    const resultat = await creerTache(proprietaire, nouvelleTacheSchema.parse({ titre: 'Préparer les mises en bouche', personneId: marc.id, demandeId: lea.id, dureeMinutes: 90 }));
    assert.ok(resultat.ok, !resultat.ok ? resultat.erreur : '');
    tacheId = resultat.ok ? resultat.id : 0;
    const [ligne] = await database.select().from(schema.workTasks).where(eq(schema.workTasks.id, tacheId));
    assert.equal(ligne?.teamId, teamA.id);
    assert.equal(ligne?.assigneeId, marc.id);
    assert.equal(ligne?.dueDate, '2027-06-12');
  });

  await t.test('erreurs claires : sans titre, client d’un autre espace, personne hors de l’équipe', async () => {
    assert.equal(nouvelleTacheSchema.safeParse({ titre: '  ' }).success, false);
    const clientEtranger = await creerTache(proprietaire, nouvelleTacheSchema.parse({ titre: 'X', demandeId: coupleB.id }));
    assert.equal(clientEtranger.ok, false);
    const personneEtrangere = await creerTache(proprietaire, nouvelleTacheSchema.parse({ titre: 'X', personneId: bruno.id }));
    assert.equal(personneEtrangere.ok, false);
  });

  await t.test('listes : « les miennes » pour la personne qui la réalise ; toute l’équipe sur demande ; jamais un autre espace', async () => {
    assert.equal((await listerTaches(membre, 'moi')).taches.some((tache) => tache.id === tacheId), true);
    assert.equal((await listerTaches(autreMembre, 'moi')).taches.some((tache) => tache.id === tacheId), false);
    const equipe = await listerTaches(autreMembre, 'equipe');
    assert.equal(equipe.taches.some((tache) => tache.id === tacheId), true);
    assert.deepEqual(equipe.membres.map((m) => m.userId).sort(), [camille.id, marc.id, nina.id].sort());
    assert.equal((await listerTaches(ailleurs, 'equipe')).taches.length, 0);
    assert.equal(filtreTachesSchema.parse({ portee: 'nimporte' }).portee, 'moi');
  });

  await t.test('détail : client et retours ; introuvable depuis un autre espace', async () => {
    const detail = await detailTache(proprietaire, tacheId);
    assert.ok(detail.ok);
    assert.equal(detail.ok && detail.detail.client?.coupleName, 'Léa et Hugo');
    const refus = await detailTache(ailleurs, tacheId);
    assert.equal(refus.ok, false);
    assert.equal(!refus.ok && refus.statut, 404);
  });

  await t.test('terminer, rouvrir, modifier : la personne qui la réalise oui, un autre membre non', async () => {
    assert.deepEqual(await modifierTache(membre, tacheId, { action: 'terminer' }), { ok: true });
    let [ligne] = await database.select().from(schema.workTasks).where(eq(schema.workTasks.id, tacheId));
    assert.equal(ligne?.status, 'terminee');
    assert.deepEqual(await modifierTache(membre, tacheId, { action: 'rouvrir' }), { ok: true });
    assert.deepEqual(await modifierTache(proprietaire, tacheId, { action: 'modifier', titre: 'Mises en bouche (120)', description: 'Sans gluten' }), { ok: true });
    [ligne] = await database.select().from(schema.workTasks).where(eq(schema.workTasks.id, tacheId));
    assert.equal(ligne?.title, 'Mises en bouche (120)');
    const refus = await modifierTache(autreMembre, tacheId, { action: 'terminer' });
    assert.equal(refus.ok, false);
    assert.equal(!refus.ok && refus.statut, 403);
    const etranger = await modifierTache(ailleurs, tacheId, { action: 'terminer' });
    assert.equal(!etranger.ok && etranger.statut, 404);
  });

  await t.test('retour sur la tâche, puis confier à quelqu’un d’autre', async () => {
    assert.deepEqual(await ajouterRetour(membre, tacheId, 'Il manque la liste des allergies.'), { ok: true });
    const detail = await detailTache(proprietaire, tacheId);
    assert.equal(detail.ok && detail.detail.feedback.length, 1);
    assert.deepEqual(await modifierTache(proprietaire, tacheId, { action: 'confier', personneId: nina.id }), { ok: true });
    const [ligne] = await database.select().from(schema.workTasks).where(eq(schema.workTasks.id, tacheId));
    assert.equal(ligne?.assigneeId, nina.id);
    assert.equal((await ajouterRetour(ailleurs, tacheId, 'x')).ok, false);
  });

  await t.test('supprimer puis restaurer ; un autre espace ne peut pas supprimer', async () => {
    assert.equal((await supprimerTache(ailleurs, tacheId)).ok, false);
    assert.deepEqual(await supprimerTache(proprietaire, tacheId), { ok: true });
    assert.equal((await listerTaches(proprietaire, 'equipe')).taches.some((tache) => tache.id === tacheId), false);
    assert.deepEqual(await modifierTache(proprietaire, tacheId, { action: 'restaurer' }), { ok: true });
    assert.equal((await listerTaches(proprietaire, 'equipe')).taches.some((tache) => tache.id === tacheId), true);
  });
});
