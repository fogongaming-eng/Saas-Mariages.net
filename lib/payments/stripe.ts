import Stripe from 'stripe';
import { redirect } from 'next/navigation';
import { Team } from '@/lib/db/schema';
import { getTeamByStripeCustomerId, getUser, updateTeamSubscription } from '@/lib/db/queries';
import { siteUrl } from '@/lib/http/site';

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

const baseUrl = () => siteUrl();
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
    client_reference_id: user.id.toString(),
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

export async function handleSubscriptionChange(subscription: Stripe.Subscription) {
  const customerId = typeof subscription.customer === 'string' ? subscription.customer : subscription.customer.id;
  const team = await getTeamByStripeCustomerId(customerId);
  if (!team) {
    console.error('Équipe introuvable pour le client Stripe', customerId);
    return;
  }
  const status = subscription.status;
  if (status === 'active' || status === 'trialing' || status === 'past_due') {
    const product = subscription.items.data[0]?.price.product;
    await updateTeamSubscription(team.id, {
      stripeSubscriptionId: subscription.id,
      stripeProductId: product ? (typeof product === 'string' ? product : product.id) : null,
      planName: product ? await productName(product) : null,
      subscriptionStatus: status,
    });
  } else if (status === 'canceled' || status === 'unpaid' || status === 'incomplete_expired') {
    await updateTeamSubscription(team.id, { stripeSubscriptionId: null, stripeProductId: null, planName: null, subscriptionStatus: status });
  }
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
