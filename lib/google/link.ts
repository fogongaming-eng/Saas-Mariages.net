import 'server-only';

import { NextResponse } from 'next/server';
import { cookieSecure } from '@/lib/http/site';
import { buildAuthUrl, createPkce, googleCredentials, newNonce, redirectUri, signOAuthCookie, SERVICE_KEYS } from './oauth';
import { OAUTH_COOKIE } from './session';

/**
 * Envoie le titulaire de l'espace chez Google pour relier son compte : une seule autorisation pour toutes les
 * applications (Gmail, Agenda, Sheets, Docs, Drive). Le retour (/api/google/callback) n'active que ce que Google a
 * réellement accordé. Renvoie null si la liaison Google n'est pas configurée sur ce serveur.
 */
export async function googleLinkResponse(p: {
  userId: number;
  teamId: number;
  gmailHistory?: 'recent' | 'all';
  /** Compte Google déjà choisi à la connexion : Google ne redemande pas lequel. */
  loginHint?: string;
}): Promise<NextResponse | null> {
  const credentials = googleCredentials();
  if (!credentials) return null;
  const services = [...SERVICE_KEYS];
  const { verifier, challenge } = createPkce();
  const nonce = newNonce();
  const cookie = await signOAuthCookie({ uid: p.userId, tid: p.teamId, services, nonce, verifier, gmailHistory: p.gmailHistory ?? 'recent' });
  const response = NextResponse.redirect(buildAuthUrl({
    clientId: credentials.clientId,
    redirectUri: redirectUri(process.env.BASE_URL || 'http://localhost:3000'),
    services,
    state: nonce,
    challenge,
    loginHint: p.loginHint,
  }));
  response.cookies.set(OAUTH_COOKIE, cookie, { httpOnly: true, secure: cookieSecure(), sameSite: 'lax', path: '/api/google', maxAge: 600 });
  return response;
}
