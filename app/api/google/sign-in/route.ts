import { NextRequest, NextResponse } from 'next/server';
import { cookieSecure } from '@/lib/http/site';
import { appUrl, GOOGLE_SIGN_IN_COOKIE } from '@/lib/google/session';
import {
  buildAuthUrl, createPkce, googleCredentials, newNonce, parseServices, redirectUri, signGoogleSignInCookie,
} from '@/lib/google/oauth';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const credentials = googleCredentials();
  if (!credentials) return NextResponse.redirect(appUrl('/connexion?googleAuth=non_configure'));

  // Services demandés par le formulaire de connexion ; Gmail seulement si sa case a été cochée.
  const services = parseServices(request.nextUrl.searchParams.getAll('services'));
  const gmailHistory = services.includes('gmail') && request.nextUrl.searchParams.get('gmailHistory') === 'all' ? 'all' : 'recent';
  const { verifier, challenge } = createPkce();
  const nonce = newNonce();
  const cookie = await signGoogleSignInCookie({ nonce, verifier, services, gmailHistory });
  const response = NextResponse.redirect(buildAuthUrl({
    clientId: credentials.clientId,
    redirectUri: redirectUri(process.env.BASE_URL || 'http://localhost:3000'),
    services,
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
