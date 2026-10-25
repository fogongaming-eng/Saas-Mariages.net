/**
 * Espace fondateur : accès réservé aux adresses de ADMIN_EMAILS, chiffres de la plateforme justes,
 * formulaire de contact validé.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { sql } from 'drizzle-orm';
import * as schema from '../lib/db/schema';
import {
  isAdminEmail, listContactMessages, listTeams, markContactRead, platformStats, saveContactMessage, signupsPerDay,
} from '../lib/admin/service';

async function setup() {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: './lib/db/migrations' });
  // Heure de la base en UTC, comme en service (moteur Aumatly, ancienne base Supabase) : PGlite prend sinon le
  // fuseau de l'ordinateur et décale les jours autour de minuit.
  await db.execute(sql`set time zone 'UTC'`);
  const old = new Date(Date.now() - 40 * 24 * 3600 * 1000);
  const [a] = await db.insert(schema.teams).values({ name: 'Studio A', subscriptionStatus: 'active', planName: 'Pro' }).returning();
  const [b] = await db.insert(schema.teams).values({ name: 'Studio B', createdAt: old }).returning();
  const [u] = await db.insert(schema.users).values({ email: 'anne@studio-a.fr', passwordHash: 'x', name: 'Anne' }).returning();
  await db.insert(schema.teamMembers).values({ userId: u!.id, teamId: a!.id, role: 'owner' });
  await db.insert(schema.leads).values([
    { teamId: a!.id, coupleName: 'Léa et Tom' },
    { teamId: a!.id, coupleName: 'Inès et Marc' },
    { teamId: b!.id, coupleName: 'Ancien', createdAt: old },
  ]);
  return { db, a: a!.id, b: b!.id };
}

test('seules les adresses de ADMIN_EMAILS ouvrent l’espace fondateur', () => {
  const env = { ADMIN_EMAILS: ' Fondateur@Aumatly.fr , associe@aumatly.fr' };
  assert.equal(isAdminEmail('fondateur@aumatly.fr', env), true);
  assert.equal(isAdminEmail('ASSOCIE@aumatly.fr', env), true);
  assert.equal(isAdminEmail('anne@studio-a.fr', env), false);
  assert.equal(isAdminEmail('fondateur@aumatly.fr', {}), false, 'aucun admin par défaut');
  assert.equal(isAdminEmail('', { ADMIN_EMAILS: '' }), false);
  assert.equal(isAdminEmail(null, env), false);
});

test('les chiffres de la plateforme comptent les bonnes périodes', async () => {
  const { db } = await setup();
  const stats = await platformStats(db);
  assert.equal(stats.teamsTotal, 2);
  assert.equal(stats.teamsNew, 1);
  assert.equal(stats.paying, 1);
  assert.equal(stats.leadsWeek, 2);
  assert.equal(stats.leadsMonth, 2);
  assert.equal(stats.costMonth, 0);
  assert.equal(stats.unread, 0);
});

test('inscriptions par jour : une valeur par jour, jours vides compris', async () => {
  const { db } = await setup();
  const series = await signupsPerDay(db, 14);
  assert.equal(series.length, 14);
  assert.equal(series.reduce((total, d) => total + d.value, 0), 1);
  assert.equal(series.at(-1)!.value, 1);
});

test('la liste des prestataires donne propriétaire et activité de chacun', async () => {
  const { db, a, b } = await setup();
  const rows = await listTeams(db);
  const ra = rows.find((r) => r.id === a)!;
  const rb = rows.find((r) => r.id === b)!;
  assert.equal(ra.ownerEmail, 'anne@studio-a.fr');
  assert.equal(ra.leads, 2);
  assert.equal(rb.ownerEmail, null);
  assert.equal(rb.leads, 1);
  assert.equal(rows[0]!.id, a, 'plus récent d’abord');
});

test('message de contact : valide enregistré, invalide refusé avec une raison claire', async () => {
  const { db } = await setup();
  assert.equal((await saveContactMessage(db, { name: 'Julie', email: 'JULIE@Mail.fr ', message: 'Bonjour, je suis photographe à Lyon.' })).ok, true);
  const bad = await saveContactMessage(db, { name: 'J', email: 'pas-une-adresse', message: 'court' });
  assert.equal(bad.ok, false);
  assert.match(bad.ok ? '' : bad.error, /nom/);
  const [message] = await listContactMessages(db);
  assert.equal(message!.email, 'julie@mail.fr');
  assert.equal((await platformStats(db)).unread, 1);
  await markContactRead(db, message!.id);
  assert.equal((await platformStats(db)).unread, 0);
});

test('message de contact : pas plus de 3 par heure depuis la même adresse', async () => {
  const { db } = await setup();
  const send = () => saveContactMessage(db, { name: 'Robot', email: 'spam@x.fr', message: 'Message répété encore et encore.' });
  for (let i = 0; i < 3; i++) assert.equal((await send()).ok, true);
  assert.equal((await send()).ok, false);
  assert.equal((await listContactMessages(db)).length, 3);
});
