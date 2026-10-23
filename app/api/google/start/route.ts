import { NextRequest, NextResponse } from 'next/server';
import { cookieSecure } from '@/lib/http/site';
import { OAUTH_COOKIE, RETURN_PATH, appUrl, currentOwner } from '@/lib/google/session';
import { buildAuthUrl, createPkce, googleCredentials, newNonce, parseServices, redirectUri, signOAuthCookie } from '@/lib/google/oauth';

export const dynamic = 'force-dynamic';

/** Démarre la liaison : « Connecter mon compte Google » envoie ici les services cochés. */
export async function GET(request: NextRequest) {
  const back = (code: string) => NextResponse.redirect(appUrl(`${RETURN_PATH}?google=${code}`));
  const owner = await currentOwner();
  if (owner.status === 'anonymous') return NextResponse.redirect(appUrl('/connexion'));
  if (owner.status === 'forbidden') return back('refuse');
  const credentials = googleCredentials();
  if (!credentials) return back('non_configure');
  const services = parseServices(request.nextUrl.searchParams.getAll('services'));
  if (services.length === 0) return back('aucun_service');
  const gmailHistory = services.includes('gmail') && request.nextUrl.searchParams.get('gmailHistory') === 'all' ? 'all' : 'recent';

  const { verifier, challenge } = createPkce();
  const nonce = newNonce();
  const cookie = await signOAuthCookie({
    uid: owner.user.id,
    tid: owner.team.id,
    services,
    nonce,
    verifier,
    gmailHistory,
    ...(owner.user.googleSubject ? { expectedSub: owner.user.googleSubject } : {}),
  });
  const response = NextResponse.redirect(buildAuthUrl({
    clientId: credentials.clientId,
    redirectUri: redirectUri(process.env.BASE_URL || 'http://localhost:3000'),
    services, state: nonce, challenge,
  }));
  response.cookies.set(OAUTH_COOKIE, cookie, { httpOnly: true, secure: cookieSecure(), sameSite: 'lax', path: '/api/google', maxAge: 600 });
  return response;
}
