import { timingSafeEqual } from 'node:crypto';
import { and, count, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { NextRequest, NextResponse, after } from 'next/server';
import { startMailboxSorting } from '@/lib/mailbox/start';
import { openSession } from '@/lib/auth/open-session';
import { db } from '@/lib/db/drizzle';
import { destinations } from '@/lib/db/schema';
import { buildGoogleConfig, googleServicesOf, isOAuthGoogle } from '@/lib/google/destination';
import {
  GoogleOAuthError, exchangeCode, fetchGoogleIdentity, googleCredentials, grantedServices, provisionFiles, redirectUri,
  verifyGoogleSignInCookie, verifyOAuthCookie,
} from '@/lib/google/oauth';
import { authenticateGoogleIdentity, GoogleSignInAccountError } from '@/lib/google/sign-in-account';
import { GOOGLE_SIGN_IN_COOKIE, OAUTH_COOKIE, RETURN_PATH, appUrl, currentOwner } from '@/lib/google/session';

export const dynamic = 'force-dynamic';

const sameText = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

async function finishGoogleSignIn(request: NextRequest, cookie: string) {
  const back = (code: string, signedIn = false) => {
    const url = signedIn
      ? appUrl(`/dashboard/automatisations?google=${code}`)
      : appUrl(`/connexion?googleAuth=${code}`);
    const response = NextResponse.redirect(url);
    response.cookies.delete({ name: GOOGLE_SIGN_IN_COOKIE, path: '/api/google' });
    return response;
  };
  const params = request.nextUrl.searchParams;
  if (params.get('error')) return back(params.get('error') === 'access_denied' ? 'annule' : 'erreur');
  const code = params.get('code');
  const state = params.get('state');
  const saved = await verifyGoogleSignInCookie(cookie);
  if (!code || !state || !saved || !sameText(state, saved.nonce)) return back('erreur');
  const credentials = googleCredentials();
  if (!credentials) return back('non_configure');

  try {
    const tokens = await exchangeCode({ code, verifier: saved.verifier, ...credentials, redirectUri: redirectUri(process.env.BASE_URL || 'http://localhost:3000') });
    const identity = await fetchGoogleIdentity(tokens.accessToken);
    if (tokens.email && tokens.email.trim().toLowerCase() !== identity.email) return back('erreur');
    const account = await authenticateGoogleIdentity(identity);
    // Remplace la session d'un autre compte ouverte dans ce navigateur (changement de compte Google).
    await openSession(account.user);

    if (saved.services.includes('gmail')) {
      if (account.role !== 'owner') return back('gmail_reserve_proprietaire', true);
      const history = saved.gmailHistory === 'all' ? '&gmailHistory=all' : '';
      const response = NextResponse.redirect(appUrl(`/api/google/start?services=gmail${history}`));
      response.cookies.delete({ name: GOOGLE_SIGN_IN_COOKIE, path: '/api/google' });
      return response;
    }
    return back('identite', true);
  } catch (error) {
    const code = error instanceof GoogleOAuthError || error instanceof GoogleSignInAccountError ? error.code : 'erreur inattendue';
    console.error('Connexion Google', code);
    if (error instanceof GoogleSignInAccountError) {
      return back(error.code === 'account_disabled' ? 'compte_desactive' : 'email_conflict');
    }
    return back('erreur');
  }
}

/** Retour de Google : vérifie l'état, échange le code, crée la destination (jeton chiffré) puis revient à Connexions. */
export async function GET(request: NextRequest) {
  const back = (code: string) => {
    const response = NextResponse.redirect(appUrl(`${RETURN_PATH}?google=${code}`));
    response.cookies.delete({ name: OAUTH_COOKIE, path: '/api/google' });
    return response;
  };
  const signInCookie = request.cookies.get(GOOGLE_SIGN_IN_COOKIE)?.value;
  if (signInCookie) return finishGoogleSignIn(request, signInCookie);
  const owner = await currentOwner();
  if (owner.status === 'anonymous') return NextResponse.redirect(appUrl('/connexion'));
  if (owner.status === 'forbidden') return back('refuse');

  const params = request.nextUrl.searchParams;
  if (params.get('error')) return back(params.get('error') === 'access_denied' ? 'annule' : 'erreur');
  const code = params.get('code');
  const state = params.get('state');
  const saved = await verifyOAuthCookie(request.cookies.get(OAUTH_COOKIE)?.value ?? '');
  // Anti-falsification : l'état doit correspondre au cookie, à la session et à l'équipe de départ.
  if (!code || !state || !saved || !sameText(state, saved.nonce) || saved.uid !== owner.user.id || saved.tid !== owner.team.id) return back('erreur');
  const credentials = googleCredentials();
  if (!credentials) return back('non_configure');

  try {
    const tokens = await exchangeCode({ code, verifier: saved.verifier, ...credentials, redirectUri: redirectUri(process.env.BASE_URL || 'http://localhost:3000') });
    const identity = await fetchGoogleIdentity(tokens.accessToken);
    if (tokens.email && tokens.email.trim().toLowerCase() !== identity.email) return back('erreur');
    const services = grantedServices(tokens.scope);
    if (!tokens.refreshToken) return back('erreur');
    if (services.length === 0) return back('aucun_service');

    const existing = (await db.select().from(destinations).where(and(eq(destinations.teamId, owner.team.id), eq(destinations.kind, 'google'))))
      .find((row) => isOAuthGoogle(row.kind, row.config) && row.config.email === identity.email);
    if (!existing) {
      const [{ value }] = await db.select({ value: count() }).from(destinations).where(eq(destinations.teamId, owner.team.id));
      if (value >= 8) return back('limite');
    }
    const files = await provisionFiles(tokens.accessToken, services, { spreadsheetId: existing?.config.spreadsheetId, documentId: existing?.config.documentId });
    const gmailHistory = saved.services.includes('gmail')
      ? saved.gmailHistory ?? 'recent'
      : existing?.config.gmailHistory === 'all' ? 'all' : 'recent';
    const config = buildGoogleConfig({ email: identity.email, refreshToken: tokens.refreshToken, services, gmailHistory, ...files });
    let destinationId = existing?.id;
    if (existing) await db.update(destinations).set({ config, enabled: true }).where(and(eq(destinations.id, existing.id), eq(destinations.teamId, owner.team.id)));
    else destinationId = (await db.insert(destinations).values({ teamId: owner.team.id, kind: 'google', label: `Google — ${identity.email}`.slice(0, 100), config }).returning({ id: destinations.id }))[0]?.id;
    // Gmail accordé : le tri démarre tout de suite, sans autre clic.
    if (services.includes('gmail') && destinationId) await startMailboxSorting(owner.team.id, destinationId, (task) => after(task));
    revalidatePath(RETURN_PATH);
    return back(files.errors.length ? 'partiel' : services.includes('gmail') ? 'tri' : 'ok');
  } catch (error) {
    // Jamais de corps de réponse ni de jeton dans les journaux : seulement le code d'erreur.
    console.error('Liaison Google', error instanceof GoogleOAuthError ? error.code : 'erreur inattendue');
    return back('erreur');
  }
}
