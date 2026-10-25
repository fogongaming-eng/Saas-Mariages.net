import { NextRequest, NextResponse } from 'next/server';
import { OAUTH_COOKIE, RETURN_PATH, appUrl, currentOwner } from '@/lib/google/session';
import { buildAuthUrl, createPkce, googleCredentials, newNonce, parseServices, redirectUri, safeReturnPath, signOAuthCookie } from '@/lib/google/oauth';
import { siteUrl } from '@/lib/http/site';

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

  const { verifier, challenge } = createPkce();
  const nonce = newNonce();
  const next = safeReturnPath(request.nextUrl.searchParams.get('next'));
  const cookie = await signOAuthCookie({ uid: owner.user.id, tid: owner.team.id, services, nonce, verifier, ...(next ? { next } : {}) });
  const response = NextResponse.redirect(buildAuthUrl({
    clientId: credentials.clientId,
    redirectUri: redirectUri(siteUrl()),
    services, state: nonce, challenge,
    loginHint: owner.user.email,
  }));
  response.cookies.set(OAUTH_COOKIE, cookie, { httpOnly: true, secure: true, sameSite: 'lax', path: '/api/google', maxAge: 600 });
  return response;
}
