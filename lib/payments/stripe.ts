import Stripe from 'stripe';
import { redirect } from 'next/navigation';
import { Team } from '@/lib/db/schema';
import { getUser } from '@/lib/db/queries';

// Repris de nextjs/saas-starter (MIT). Adapté : euros, français, essai offert une seule fois,
// nom du forfait toujours résolu, application utilisable sans clé Stripe (paiement désactivé).

const globalForStripe = globalThis as unknown as { __stripe?: Stripe };

export function stripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

export function getStripe(): Stripe {
  if (!process.env.STRIPE_SECRET_KEY) throw new Error('STRIPE_SECRET_KEY manquante');
  globalForStripe.__stripe ??= new Stripe(process.env.STRIPE_SECRET_KEY, { apiVersion: '2025-08-27.basil' });
  return globalForStripe.__stripe;
}

const baseUrl = () => process.env.BASE_URL || 'http://localhost:3000';
export const TRIAL_DAYS = 14;

export async function createCheckoutSession({ team, priceId }: { team: Team | null; priceId: string }) {
  const user = await getUser();
  if (!team || !user) redirect(`/inscription?redirect=checkout&priceId=${encodeURIComponent(priceId)}`);
  if (!stripeConfigured()) redirect('/tarifs?paiement=indisponible');

  const session = await getStripe().checkout.sessions.create({
    mode: 'subscription',
    locale: 'fr',
    line_items: [{ price: priceId, quantity: 1 }],
    success_url: `${baseUrl()}/api/stripe/checkout?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${baseUrl()}/tarifs`,
    customer: team.stripeCustomerId || undefined,
    customer_email: team.stripeCustomerId ? undefined : user.email,
    customer_update: team.stripeCustomerId ? { name: 'auto', address: 'auto' } : undefined,
    // L'équipe payée : le webhook s'en sert pour rattacher l'abonnement même si la page de retour n'est jamais vue.
    client_reference_id: team.id.toString(),
    metadata: { teamId: String(team.id), userId: String(user.id) },
    billing_address_collection: 'required',
    tax_id_collection: { enabled: true },
    allow_promotion_codes: true,
    subscription_data: team.stripeCustomerId ? undefined : { trial_period_days: TRIAL_DAYS },
  });
  redirect(session.url!);
}

export async function createCustomerPortalSession(team: Team) {
  if (!team.stripeCustomerId || !team.stripeProductId || !stripeConfigured()) redirect('/tarifs');
  const stripe = getStripe();

  let configuration: Stripe.BillingPortal.Configuration;
  const configurations = await stripe.billingPortal.configurations.list();
  if (configurations.data.length > 0) {
    configuration = configurations.data[0];
  } else {
    const products = await stripe.products.list({ active: true });
    const productsWithPrices = await Promise.all(products.data.map(async (product) => ({
      product: product.id,
      prices: (await stripe.prices.list({ product: product.id, active: true })).data.map((price) => price.id),
    })));
    configuration = await stripe.billingPortal.configurations.create({
      business_profile: { headline: 'Gérer votre abonnement' },
      features: {
        subscription_update: {
          enabled: true,
          default_allowed_updates: ['price', 'promotion_code'],
          proration_behavior: 'create_prorations',
          products: productsWithPrices.filter((entry) => entry.prices.length > 0),
        },
        subscription_cancel: {
          enabled: true,
          mode: 'at_period_end',
          cancellation_reason: { enabled: true, options: ['too_expensive', 'missing_features', 'switched_service', 'unused', 'other'] },
        },
        payment_method_update: { enabled: true },
        invoice_history: { enabled: true },
      },
    });
  }

  return stripe.billingPortal.sessions.create({
    customer: team.stripeCustomerId,
    return_url: `${baseUrl()}/dashboard/abonnement`,
    configuration: configuration.id,
    locale: 'fr',
  });
}

async function productName(product: string | Stripe.Product | Stripe.DeletedProduct): Promise<string | null> {
  if (typeof product !== 'string') return 'name' in product ? product.name : null;
  return (await getStripe().products.retrieve(product)).name;
}

/** Traduit un abonnement Stripe dans le format du service (`lib/payments/billing.ts`). */
export async function subscriptionChangeFrom(subscription: Stripe.Subscription) {
  const product = subscription.items.data[0]?.price.product;
  return {
    customerId: typeof subscription.customer === 'string' ? subscription.customer : subscription.customer.id,
    subscriptionId: subscription.id,
    status: subscription.status,
    productId: product ? (typeof product === 'string' ? product : product.id) : null,
    planName: product ? (await productName(product))?.slice(0, 50) ?? null : null,
  };
}

/** Lit un paiement terminé chez Stripe et renvoie ce qu'il faut rattacher à l'équipe. */
export async function checkoutLinkFrom(sessionId: string) {
  const stripe = getStripe();
  const session = await stripe.checkout.sessions.retrieve(sessionId, { expand: ['subscription.items.data.price.product'] });
  const subscription = session.subscription;
  if (!session.customer || !subscription || typeof subscription === 'string') return null;
  const change = await subscriptionChangeFrom(subscription);
  return {
    teamId: Number(session.metadata?.teamId ?? session.client_reference_id),
    customerId: typeof session.customer === 'string' ? session.customer : session.customer.id,
    subscriptionId: subscription.id,
    productId: change.productId,
    planName: change.planName,
    status: subscription.status,
  };
}

export type StripePrice = { id: string; productName: string; unitAmount: number | null; currency: string; interval?: string };

/** Prix récurrents actifs, avec le nom du produit (Essentiel, Pro). Vide si Stripe n'est pas configuré. */
export async function getStripePrices(): Promise<StripePrice[]> {
  if (!stripeConfigured()) return [];
  try {
    const prices = await getStripe().prices.list({ expand: ['data.product'], active: true, type: 'recurring' });
    return prices.data.map((price) => ({
      id: price.id,
      productName: typeof price.product === 'object' && 'name' in price.product ? price.product.name : '',
      unitAmount: price.unit_amount,
      currency: price.currency,
      interval: price.recurring?.interval,
    }));
  } catch (error) {
    console.error('Lecture des prix Stripe impossible', error);
    return [];
  }
}
