import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db/drizzle';
import { getTeamForUser, getUser } from '@/lib/db/queries';
import { checkoutLinkFrom, stripeConfigured } from '@/lib/payments/stripe';
import { linkCheckout } from '@/lib/payments/billing';

/**
 * Retour de Stripe après paiement. Le webhook fait déjà le rattachement ; ici on le fait aussi, tout de suite,
 * pour que l'écran affiche le bon forfait. On ne connecte personne : il faut déjà être connecté à l'équipe payée.
 */
export async function GET(request: NextRequest) {
  const sessionId = request.nextUrl.searchParams.get('session_id');
  const back = (state: string) => NextResponse.redirect(new URL(`/dashboard/abonnement?paiement=${state}`, request.url));
  if (!sessionId || !stripeConfigured()) return NextResponse.redirect(new URL('/tarifs', request.url));

  const user = await getUser();
  if (!user) return NextResponse.redirect(new URL('/connexion?redirect=/dashboard/abonnement', request.url));

  try {
    const [team, link] = await Promise.all([getTeamForUser(), checkoutLinkFrom(sessionId)]);
    if (!team || !link || link.teamId !== team.id) return back('erreur');
    await linkCheckout(db, link);
    return back('confirme');
  } catch (error) {
    console.error('Retour de paiement : échec', error);
    return back('erreur');
  }
}
