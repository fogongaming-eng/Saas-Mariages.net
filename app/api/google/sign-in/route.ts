import { NextResponse } from 'next/server';
import { cookieSecure } from '@/lib/http/site';
import { appUrl, GOOGLE_SIGN_IN_COOKIE } from '@/lib/google/session';
import { buildAuthUrl, createPkce, googleCredentials, newNonce, redirectUri, signGoogleSignInCookie } from '@/lib/google/oauth';

export const dynamic = 'force-dynamic';

/**
 * « Continuer avec Google » : d'abord l'identité seule (choix du compte, sans écran d'autorisation à chaque
 * connexion). Si l'espace n'a pas encore de liaison Google complète, le retour enchaîne aussitôt sur l'autorisation
 * de toutes les applications (voir /api/google/callback) : rien d'autre à cocher ni à relier ensuite.
 */
export async function GET() {
  const credentials = googleCredentials();
  if (!credentials) return NextResponse.redirect(appUrl('/connexion?googleAuth=non_configure'));

  const { verifier, challenge } = createPkce();
  const nonce = newNonce();
  const cookie = await signGoogleSignInCookie({ nonce, verifier, services: [], gmailHistory: 'recent' });
  const response = NextResponse.redirect(buildAuthUrl({
    clientId: credentials.clientId,
    redirectUri: redirectUri(process.env.BASE_URL || 'http://localhost:3000'),
    services: [],
    state: nonce,
    challenge,
  }));
  response.cookies.set(GOOGLE_SIGN_IN_COOKIE, cookie, {
    httpOnly: true,
    secure: cookieSecure(),
    sameSite: 'lax',
    path: '/api/google',
    maxAge: 600,
  });
  return response;
}
