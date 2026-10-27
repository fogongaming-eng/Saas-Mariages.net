import { timingSafeEqual } from 'node:crypto';
import { and, count, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { NextRequest, NextResponse, after } from 'next/server';
import { startMailboxSorting } from '@/lib/mailbox/start';
import { setSessionOnResponse } from '@/lib/auth/session';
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
  const params = request.nextUrl.searchParams;
  if (params.get('error')) {
    const code = params.get('error') === 'access_denied' ? 'annule' : 'erreur';
    const response = NextResponse.redirect(appUrl('/connexion?googleAuth=' + code));
    response.cookies.delete({ name: GOOGLE_SIGN_IN_COOKIE, path: '/api/google' });
    return response;
  }
  const code = params.get('code');
  const state = params.get('state');
  const saved = await verifyGoogleSignInCookie(cookie);
  if (!code || !state || !saved || !sameText(state, saved.nonce)) {
    const response = NextResponse.redirect(appUrl('/connexion?googleAuth=erreur'));
    response.cookies.delete({ name: GOOGLE_SIGN_IN_COOKIE, path: '/api/google' });
    return response;
  }
  const credentials = googleCredentials();
  if (!credentials) {
    const response = NextResponse.redirect(appUrl('/connexion?googleAuth=non_configure'));
    response.cookies.delete({ name: GOOGLE_SIGN_IN_COOKIE, path: '/api/google' });
    return response;
  }

  try {
    const tokens = await exchangeCode({ code, verifier: saved.verifier, ...credentials, redirectUri: redirectUri(process.env.BASE_URL || 'http://localhost:3000') });
    const identity = await fetchGoogleIdentity(tokens.accessToken);
    if (tokens.email && tokens.email.trim().toLowerCase() !== identity.email) {
      const response = NextResponse.redirect(appUrl('/connexion?googleAuth=erreur'));
      response.cookies.delete({ name: GOOGLE_SIGN_IN_COOKIE, path: '/api/google' });
      return response;
    }
    const account = await authenticateGoogleIdentity(identity);

    const response = NextResponse.redirect(appUrl('/dashboard'));
    response.cookies.delete({ name: GOOGLE_SIGN_IN_COOKIE, path: '/api/google' });
    await setSessionOnResponse(response, account.user);

    if (!tokens.refreshToken) return response;
    const granted = grantedServices(tokens.scope);
    // Force TOUS les services Google (mail, agenda, drive, sheets, docs) pour les propriÃ©taires
    // C'est le comportement par dÃ©faut : tous les services sont connectÃ©s automatiquement
    const allServices: string[] = ['gmail', 'calendar', 'sheets', 'docs', 'drive'];
    const servicesToConnect: any = account.role === 'owner' ? allServices : granted.filter((s) => allServices.includes(s as any));
    if (saved.services.length > 0 && servicesToConnect.length > 0 && account.role === 'owner') {
      const existing = (await db.select().from(destinations).where(and(eq(destinations.teamId, account.team.id), eq(destinations.kind, 'google'))))
        .find((row) => isOAuthGoogle(row.kind, row.config) && row.config.email === identity.email);
      if (!existing) {
        const [{ value }] = await db.select({ value: count() }).from(destinations).where(eq(destinations.teamId, account.team.id));
        if (value >= 8) { const response = NextResponse.redirect(appUrl('/dashboard/destinations?erreur=limite')); response.cookies.delete({ name: GOOGLE_SIGN_IN_COOKIE, path: '/api/google' }); return response; }
      }
      // PrÃ©parer l'historique Gmail selon les services sÃ©lectionnÃ©s
      const hasGmail = servicesToConnect.includes('gmail');
      const gmailHistory = hasGmail
        ? (saved?.gmailHistory ?? 'recent')
        : (existing?.config?.gmailHistory === 'all' ? 'all' : 'recent');
      // Construire la config avec TOUS les services demandÃ©s
      const config = buildGoogleConfig({ email: identity.email, refreshToken: tokens.refreshToken, services: servicesToConnect, gmailHistory, ...{} });
      let destinationId = existing?.id;
      if (existing) {
        await db.update(destinations).set({ config, enabled: true }).where(and(eq(destinations.id, existing.id), eq(destinations.teamId, account.team.id)));
        // Si Gmail vient d'Ãªtre ajoutÃ© ou rÃ©activÃ©, dÃ©marrer le tri
        if (hasGmail && destinationId) await startMailboxSorting(account.team.id, destinationId, (task) => after(task));
      } else {
        destinationId = (await db.insert(destinations).values({ teamId: account.team.id, kind: 'google', label: `Google â€” ${identity.email}`.slice(0, 100), config }).returning({ id: destinations.id }))[0]?.id;
        // Si Gmail inclus, dÃ©marrer le tri immÃ©diatement
        if (hasGmail && destinationId) await startMailboxSorting(account.team.id, destinationId, (task) => after(task));
      }
      revalidatePath(RETURN_PATH);
    }
    return response;
  } catch (error) {
    console.error('CRASH GOOGLE CALLBACK D\u00c9TAILL\u00c9 :', error);
    const response = NextResponse.redirect(appUrl('/connexion?googleAuth=erreur'));
    response.cookies.delete({ name: GOOGLE_SIGN_IN_COOKIE, path: '/api/google' });
    return response;
  }
}

/** Retour de Google : vÃ©rifie l'Ã©tat, Ã©change le code, crÃ©e la destination (jeton chiffrÃ©) puis revient Ã  Connexions. */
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
  // Anti-falsification : l'Ã©tat doit correspondre au cookie, Ã  la session et Ã  l'Ã©quipe de dÃ©part.
  if (!code || !state || !saved || !sameText(state, saved.nonce) || saved.uid !== owner.user.id || saved.tid !== owner.team.id) return back('erreur');
  const credentials = googleCredentials();
  if (!credentials) return back('non_configure');

  try {
    const tokens = await exchangeCode({ code, verifier: saved.verifier, ...credentials, redirectUri: redirectUri(process.env.BASE_URL || 'http://localhost:3000') });
    const identity = await fetchGoogleIdentity(tokens.accessToken);
    if (tokens.email && tokens.email.trim().toLowerCase() !== identity.email) return back('erreur');
    if (saved.expectedSub && saved.expectedSub !== identity.subject) return back('compte_different');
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
    else destinationId = (await db.insert(destinations).values({ teamId: owner.team.id, kind: 'google', label: `Google â€” ${identity.email}`.slice(0, 100), config }).returning({ id: destinations.id }))[0]?.id;
    // Gmail accordÃ© : le tri dÃ©marre tout de suite, sans autre clic.
    if (services.includes('gmail') && destinationId) await startMailboxSorting(owner.team.id, destinationId, (task) => after(task));
    revalidatePath(RETURN_PATH);
    return back(files.errors.length ? 'partiel' : services.includes('gmail') ? 'tri' : 'ok');
  } catch (error) {
    // Jamais de corps de rÃ©ponse ni de jeton dans les journaux : seulement le code d'erreur.
    console.error('Liaison Google', error instanceof GoogleOAuthError ? error.code : 'erreur inattendue');
    return back('erreur');
  }
}
