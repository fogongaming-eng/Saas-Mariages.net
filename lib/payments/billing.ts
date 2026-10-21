/**
 * Abonnements : ce que Stripe nous dit, appliqué une seule fois et à la bonne équipe.
 * Repris de l'esprit d'Open SaaS (MIT) : chaque événement de webhook est enregistré avant d'être appliqué,
 * et le paiement est rattaché à l'équipe par le webhook lui-même (pas seulement par la page de retour,
 * que le client peut fermer avant la redirection).
 */
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import { processedWebhookEvents, teams } from '@/lib/db/schema';

// Fonctionne avec la base de l'application comme avec une base de test.
type Db = PgDatabase<any, any>;

/** Statuts qui donnent accès au forfait payé. */
export const PAID_STATUSES = ['active', 'trialing', 'past_due'] as const;
const ENDED_STATUSES = ['canceled', 'unpaid', 'incomplete_expired'];

export const isPaying = (status: string | null | undefined) => PAID_STATUSES.includes(status as never);

/**
 * Réserve un événement Stripe. `false` = déjà vu : ne rien refaire.
 * Si l'application de l'événement échoue ensuite, `releaseWebhookEvent` le libère pour que Stripe le renvoie.
 */
export async function claimWebhookEvent(db: Db, event: { id: string; type: string }): Promise<boolean> {
  const rows = await db.insert(processedWebhookEvents)
    .values({ id: event.id, type: event.type.slice(0, 80) })
    .onConflictDoNothing()
    .returning({ id: processedWebhookEvents.id });
  return rows.length > 0;
}

export async function releaseWebhookEvent(db: Db, eventId: string) {
  await db.delete(processedWebhookEvents).where(eq(processedWebhookEvents.id, eventId));
}

/** Ce qu'on garde d'un paiement terminé (checkout.session.completed ou page de retour). */
export const CheckoutLinkSchema = z.object({
  teamId: z.coerce.number().int().positive(),
  customerId: z.string().min(1),
  subscriptionId: z.string().min(1),
  productId: z.string().min(1).nullable(),
  planName: z.string().max(50).nullable(),
  status: z.string().min(1).max(20),
});
export type CheckoutLink = z.infer<typeof CheckoutLinkSchema>;

/** Rattache le client Stripe et l'abonnement à l'équipe. Rejouable sans effet de bord. */
export async function linkCheckout(db: Db, input: CheckoutLink) {
  const link = CheckoutLinkSchema.parse(input);
  const updated = await db.update(teams).set({
    stripeCustomerId: link.customerId,
    stripeSubscriptionId: link.subscriptionId,
    stripeProductId: link.productId,
    planName: link.planName,
    subscriptionStatus: link.status,
    updatedAt: new Date(),
  }).where(eq(teams.id, link.teamId)).returning({ id: teams.id });
  return updated.length > 0;
}

export const SubscriptionChangeSchema = z.object({
  customerId: z.string().min(1),
  subscriptionId: z.string().min(1),
  status: z.string().min(1).max(20),
  productId: z.string().nullable(),
  planName: z.string().max(50).nullable(),
});

/** Abonnement créé, modifié ou résilié : met à jour l'équipe qui porte ce client Stripe. */
export async function applySubscriptionChange(db: Db, input: z.infer<typeof SubscriptionChangeSchema>) {
  const change = SubscriptionChangeSchema.parse(input);
  const [team] = await db.select({ id: teams.id }).from(teams).where(eq(teams.stripeCustomerId, change.customerId)).limit(1);
  if (!team) return { applied: false as const, reason: 'equipe-inconnue' };
  if (isPaying(change.status)) {
    await db.update(teams).set({
      stripeSubscriptionId: change.subscriptionId,
      stripeProductId: change.productId,
      planName: change.planName,
      subscriptionStatus: change.status,
      updatedAt: new Date(),
    }).where(eq(teams.id, team.id));
  } else if (ENDED_STATUSES.includes(change.status)) {
    await db.update(teams).set({
      stripeSubscriptionId: null, stripeProductId: null, planName: null,
      subscriptionStatus: change.status, updatedAt: new Date(),
    }).where(eq(teams.id, team.id));
  } else {
    // incomplete, paused… : on note le statut sans retirer l'abonnement connu.
    await db.update(teams).set({ subscriptionStatus: change.status, updatedAt: new Date() }).where(eq(teams.id, team.id));
  }
  return { applied: true as const, teamId: team.id as number };
}
