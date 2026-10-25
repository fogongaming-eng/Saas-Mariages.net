import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { getSessionCookie } from 'better-auth/cookies';
import { loopbackRedirect } from '@/lib/http/site';

// 1. Une seule adresse pour ce poste (127.0.0.1 ↔ localhost) : sinon deux jeux de cookies, session perdue
//    et retour de Google refusé.
// 2. Filtre rapide : sans cookie de session, l'espace client renvoie vers la connexion. La session elle-même
//    est vérifiée en base à chaque page (lib/auth/session.ts) : un cookie volé puis révoqué, ou expiré,
//    ne donne accès à rien.
export function middleware(request: NextRequest) {
  if (request.method === 'GET' || request.method === 'HEAD') {
    const canonical = loopbackRedirect(request.url, request.headers.get('host'));
    if (canonical) return NextResponse.redirect(canonical);
  }
  if (request.nextUrl.pathname.startsWith('/dashboard') && !getSessionCookie(request, { cookiePrefix: 'aumatly' })) {
    const url = new URL('/connexion', request.url);
    url.searchParams.set('suite', request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  // Toutes les pages ; ni les API (appelées par l'application Android et les services), ni les fichiers.
  matcher: ['/((?!api/|_next/|android/|favicon\\.ico|.*\\.[a-z0-9]{2,5}$).*)'],
};
