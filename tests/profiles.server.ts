import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { eq, isNull } from 'drizzle-orm';
import * as schema from '@/lib/db/schema';
import { LAUNCH_PLAN, PLANS } from '@/lib/plans';
import { sessionRevoked } from '@/lib/auth/session';
import {
  ProfileError, consumeLoginToken, createLoginToken, createProfile, isProfileEmail, profileUsage, removeProfile, signOutDevices,
  type ProfileActor,
} from '@/lib/team/profiles';

// Un traiteur crée le profil de son cuisinier, connecte la tablette de la cuisine par QR code, puis la déconnecte.
test('profils : création limitée par l’offre, QR code à usage unique, déconnexion des appareils, isolation', async (t) => {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  (globalThis as typeof globalThis & { __db?: unknown }).__db = database;
  t.after(() => client.close());

  const [teamA, teamB] = await database.insert(schema.teams).values([{ name: 'Traiteur Saveurs' }, { name: 'Autre traiteur' }]).returning();
  const [owner, coOwner, outsider] = await database.insert(schema.users).values([
    { name: 'Inès', email: 'ines@saveurs.fr' }, { name: 'Marc', email: 'marc@saveurs.fr' }, { name: 'Zoé', email: 'zoe@autre.fr' },
  ]).returning();
  await database.insert(schema.teamMembers).values([
    { teamId: teamA!.id, userId: owner!.id, role: 'owner' }, { teamId: teamB!.id, userId: outsider!.id, role: 'owner' },
  ]);
  const ines: ProfileActor = { teamId: teamA!.id, userId: owner!.id, isOwner: true };
  const zoe: ProfileActor = { teamId: teamB!.id, userId: outsider!.id, isOwner: true };

  let leoId = 0;
  await t.test('le propriétaire crée un profil sans e-mail ni mot de passe ; la limite de l’offre est tenue', async () => {
    const leo = await createProfile(ines, LAUNCH_PLAN, { name: 'Léo', job: 'Cuisinier' });
    leoId = leo.id;
    assert.equal(leo.kind, 'profil');
    assert.ok(isProfileEmail(leo.email), 'adresse interne jamais joignable');
    assert.equal(leo.passwordHash, '');
    const [member] = await database.select().from(schema.teamMembers).where(eq(schema.teamMembers.userId, leo.id));
    assert.equal(member!.job, 'Cuisinier');
    assert.deepEqual(await profileUsage(teamA!.id, LAUNCH_PLAN), { used: 2, max: 2 });
    await assert.rejects(createProfile(ines, LAUNCH_PLAN, { name: 'Sam' }), /comprend 2 profils/);
    await assert.rejects(createProfile({ ...ines, isOwner: false }, PLANS.pro, { name: 'Sam' }), ProfileError);
    await assert.rejects(createProfile(ines, PLANS.pro, { name: '   ' }), /Donnez un nom/);
  });

  await t.test('QR code : jeton à usage unique, qui ouvre le bon profil ; périmé ou déjà servi, il est refusé', async () => {
    const { token, expiresAt } = await createLoginToken(ines, leoId);
    assert.ok(expiresAt.getTime() - Date.now() <= 10 * 60_000 + 1000);
    const [stored] = await database.select().from(schema.profileLogins).where(eq(schema.profileLogins.userId, leoId));
    assert.notEqual(stored!.tokenHash, token, 'seule l’empreinte du jeton est gardée');
    const user = await consumeLoginToken(token, 'Android · Chrome');
    assert.equal(user.id, leoId);
    await assert.rejects(consumeLoginToken(token, null), /déjà servi/);
    const old = await createLoginToken(ines, leoId);
    await database.update(schema.profileLogins).set({ expiresAt: new Date(Date.now() - 1000) }).where(isNull(schema.profileLogins.usedAt));
    await assert.rejects(consumeLoginToken(old.token, null), /expiré/);
    await assert.rejects(consumeLoginToken('pas-un-jeton', null), /pas valable/);
  });

  await t.test('droits : chacun connecte ses appareils ; le compte d’un autre propriétaire ne s’ouvre jamais par QR ; autre équipe refusée', async () => {
    await database.insert(schema.teamMembers).values({ teamId: teamA!.id, userId: coOwner!.id, role: 'owner' });
    const leo: ProfileActor = { teamId: teamA!.id, userId: leoId, isOwner: false };
    assert.ok((await createLoginToken(leo, leoId)).token, 'le profil connecte son autre appareil');
    await assert.rejects(createLoginToken(leo, owner!.id), /Seul le propriétaire/);
    await assert.rejects(createLoginToken(ines, coOwner!.id), /propriétaire ne se connecte pas/);
    assert.ok((await createLoginToken(ines, owner!.id)).token, 'le propriétaire connecte son propre téléphone');
    await assert.rejects(createLoginToken(zoe, leoId), /ne fait pas partie de votre équipe/);
  });

  await t.test('déconnecter les appareils : toute session ouverte avant est refusée, les codes en attente aussi', async () => {
    const pendingCode = await createLoginToken(ines, leoId);
    const before = new Date(Date.now() - 5_000).toISOString();
    await signOutDevices(ines, leoId);
    const [leo] = await database.select().from(schema.users).where(eq(schema.users.id, leoId));
    assert.ok(leo!.sessionsValidAfter);
    assert.equal(sessionRevoked({ since: before }, leo!.sessionsValidAfter), true);
    assert.equal(sessionRevoked({}, leo!.sessionsValidAfter), true, 'une session sans date de début est refusée');
    assert.equal(sessionRevoked({ since: new Date(Date.now() + 1000).toISOString() }, leo!.sessionsValidAfter), false);
    assert.equal(sessionRevoked({ since: before }, null), false);
    await assert.rejects(consumeLoginToken(pendingCode.token, null), /déjà servi/);
  });

  await t.test('retirer un profil : il disparaît de l’équipe et son QR code ne marche plus', async () => {
    const code = await createLoginToken(ines, leoId);
    await assert.rejects(removeProfile(ines, owner!.id), /propre profil/);
    await removeProfile(ines, leoId);
    const [leo] = await database.select().from(schema.users).where(eq(schema.users.id, leoId));
    assert.ok(leo!.deletedAt);
    await assert.rejects(consumeLoginToken(code.token, null), /ne fait plus partie|déjà servi|expiré/);
    assert.deepEqual(await profileUsage(teamA!.id, LAUNCH_PLAN), { used: 2, max: 2 });
  });
});
