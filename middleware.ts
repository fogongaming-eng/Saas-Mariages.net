import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { getSessionCookie } from 'better-auth/cookies';

// Filtre rapide : sans cookie de session, l'espace client renvoie vers la connexion.
// La session elle-même est vérifiée en base à chaque page (lib/auth/session.ts) : un cookie volé
// puis révoqué, ou expiré, ne donne accès à rien.
export function middleware(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith('/dashboard') && !getSessionCookie(request, { cookiePrefix: 'aumatly' })) {
    const url = new URL('/connexion', request.url);
    url.searchParams.set('suite', request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/dashboard/:path*'],
};
