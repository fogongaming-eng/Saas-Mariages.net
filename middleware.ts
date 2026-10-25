import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { getSessionCookie } from 'better-auth/cookies';
import { signToken, verifyToken } from '@/lib/auth/session';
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
      const expiresInOneDay = new Date(Date.now() + 24 * 60 * 60 * 1000);

      res.cookies.set({
        name: 'session',
        value: await signToken({
          ...parsed,
          expires: expiresInOneDay.toISOString()
        }),
        httpOnly: true,
        secure: cookieSecure(),
        sameSite: 'lax',
        expires: expiresInOneDay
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
