/**
 * Abonnements sur une vraie base (PGlite, migrations du dépôt) : un événement Stripe n'est appliqué qu'une fois,
 * le paiement est rattaché à la bonne équipe, la résiliation retire le forfait, les autres équipes ne bougent pas.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { eq } from 'drizzle-orm';
import * as schema from '../lib/db/schema';
import { applySubscriptionChange, claimWebhookEvent, isPaying, linkCheckout, releaseWebhookEvent } from '../lib/payments/billing';

async function setup() {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: './lib/db/migrations' });
  const [a] = await db.insert(schema.teams).values({ name: 'Studio A' }).returning();
  const [b] = await db.insert(schema.teams).values({ name: 'Studio B', stripeCustomerId: 'cus_B', planName: 'Pro', subscriptionStatus: 'active' }).returning();
  const team = async (id: number) => (await db.select().from(schema.teams).where(eq(schema.teams.id, id)))[0]!;
  return { db, a: a!.id, b: b!.id, team };
}

const link = (teamId: number) => ({
  teamId, customerId: 'cus_A', subscriptionId: 'sub_A', productId: 'prod_pro', planName: 'Pro', status: 'trialing',
});

test('un événement Stripe reçu deux fois n’est traité qu’une fois', async () => {
  const { db } = await setup();
  assert.equal(await claimWebhookEvent(db, { id: 'evt_1', type: 'checkout.session.completed' }), true);
  assert.equal(await claimWebhookEvent(db, { id: 'evt_1', type: 'checkout.session.completed' }), false);
});

test('un événement libéré après un échec peut être retraité', async () => {
  const { db } = await setup();
  await claimWebhookEvent(db, { id: 'evt_2', type: 'customer.subscription.updated' });
  await releaseWebhookEvent(db, 'evt_2');
  assert.equal(await claimWebhookEvent(db, { id: 'evt_2', type: 'customer.subscription.updated' }), true);
});

test('le paiement est rattaché à l’équipe payée, sans toucher l’autre', async () => {
  const { db, a, b, team } = await setup();
  assert.equal(await linkCheckout(db, link(a)), true);
  assert.equal(await linkCheckout(db, link(a)), true, 'rejouable');
  const ta = await team(a);
  assert.equal(ta.stripeCustomerId, 'cus_A');
  assert.equal(ta.planName, 'Pro');
  assert.equal(ta.subscriptionStatus, 'trialing');
  const tb = await team(b);
  assert.equal(tb.stripeCustomerId, 'cus_B');
});

test('un rattachement mal formé est refusé', async () => {
  const { db } = await setup();
  await assert.rejects(linkCheckout(db, { ...link(0), teamId: Number.NaN }));
  assert.equal(await linkCheckout(db, link(9999)), false, 'équipe inconnue : rien de modifié');
});

test('la résiliation retire le forfait, la mise à jour le change', async () => {
  const { db, b, team } = await setup();
  await applySubscriptionChange(db, { customerId: 'cus_B', subscriptionId: 'sub_B', status: 'active', productId: 'prod_e', planName: 'Essentiel' });
  assert.equal((await team(b)).planName, 'Essentiel');
  await applySubscriptionChange(db, { customerId: 'cus_B', subscriptionId: 'sub_B', status: 'canceled', productId: null, planName: null });
  const tb = await team(b);
  assert.equal(tb.planName, null);
  assert.equal(tb.stripeSubscriptionId, null);
  assert.equal(tb.subscriptionStatus, 'canceled');
});

test('un client Stripe inconnu ne modifie aucune équipe', async () => {
  const { db, a, team } = await setup();
  const result = await applySubscriptionChange(db, { customerId: 'cus_X', subscriptionId: 'sub_X', status: 'active', productId: 'p', planName: 'Pro' });
  assert.equal(result.applied, false);
  assert.equal((await team(a)).planName, null);
});

test('statuts payants', () => {
  assert.equal(isPaying('active'), true);
  assert.equal(isPaying('trialing'), true);
  assert.equal(isPaying('canceled'), false);
  assert.equal(isPaying(null), false);
});
