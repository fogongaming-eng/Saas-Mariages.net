import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { getSessionCookie } from 'better-auth/cookies';
import { sessionTtlDays, signToken, verifyToken } from '@/lib/auth/session';
import { canonicalUrl, cookieSecure } from '@/lib/http/site';

const protectedRoutes = '/dashboard';

export async function middleware(request: NextRequest) {
  const canonical = canonicalUrl(request.url);
  if (canonical) return NextResponse.redirect(canonical);

  const { pathname } = request.nextUrl;
  const sessionCookie = request.cookies.get('session');
  const betterAuthCookie = getSessionCookie(request);
  const isProtectedRoute = pathname.startsWith(protectedRoutes);

  if (isProtectedRoute && !sessionCookie && !betterAuthCookie) {
    return NextResponse.redirect(new URL('/connexion', request.url));
  }

  let res = NextResponse.next();

  if (sessionCookie && request.method === 'GET') {
    try {
      const parsed = await verifyToken(sessionCookie.value);
      // Session glissante : un jour d'ordinaire, plus pour un appareil connecté à un profil par QR code.
      const expires = new Date(Date.now() + sessionTtlDays(parsed) * 24 * 60 * 60 * 1000);

      res.cookies.set({
        name: 'session',
        value: await signToken({
          user: parsed.user,
          expires: expires.toISOString(),
          ...(parsed.since ? { since: parsed.since } : {}),
          ...(parsed.ttlDays ? { ttlDays: parsed.ttlDays } : {}),
        }),
        httpOnly: true,
        secure: cookieSecure(),
        sameSite: 'lax',
        expires
      });
    } catch (error) {
      console.error('Error updating session:', error);
      res.cookies.delete('session');
      if (isProtectedRoute && !betterAuthCookie) {
        return NextResponse.redirect(new URL('/connexion', request.url));
      }
    }
  }

  return res;
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)'],
  runtime: 'nodejs'
};
