import Stripe from 'stripe';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db/drizzle';
import { checkoutLinkFrom, getStripe, stripeConfigured, subscriptionChangeFrom } from '@/lib/payments/stripe';
import { applySubscriptionChange, claimWebhookEvent, linkCheckout, releaseWebhookEvent } from '@/lib/payments/billing';

/**
 * Webhook Stripe : signature vérifiée, chaque événement appliqué une seule fois (table processed_webhook_events).
 * En cas d'échec, l'événement est libéré et Stripe le renverra (réponse 500).
 */
export async function POST(request: NextRequest) {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!webhookSecret || !stripeConfigured()) {
    return NextResponse.json({ error: 'Stripe non configuré.' }, { status: 503 });
  }
  const payload = await request.text();
  const signature = request.headers.get('stripe-signature') ?? '';

  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(payload, signature, webhookSecret);
  } catch {
    return NextResponse.json({ error: 'Signature invalide.' }, { status: 400 });
  }

  if (!(await claimWebhookEvent(db, event))) return NextResponse.json({ received: true, duplicate: true });

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        if (session.mode !== 'subscription') break;
        const link = await checkoutLinkFrom(session.id);
        if (link) await linkCheckout(db, link);
        break;
      }
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted':
        await applySubscriptionChange(db, await subscriptionChangeFrom(event.data.object as Stripe.Subscription));
        break;
      default:
        break;
    }
  } catch (error) {
    console.error('Webhook Stripe : échec du traitement', event.type, error);
    await releaseWebhookEvent(db, event.id);
    return NextResponse.json({ error: 'Traitement impossible.' }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
