import { timingSafeEqual } from 'node:crypto';
import { and, count, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { NextRequest, NextResponse, after } from 'next/server';
import { startMailboxSorting } from '@/lib/mailbox/start';
import { openSession } from '@/lib/auth/open-session';
import { db } from '@/lib/db/drizzle';
import { destinations } from '@/lib/db/schema';
import { syncDriveIndex } from '@/lib/drive/index-service';
import { buildGoogleConfig, googleLinkComplete, isOAuthGoogle } from '@/lib/google/destination';
import { googleLinkResponse } from '@/lib/google/link';
import { fetchGoogleProfile, saveGoogleProfile } from '@/lib/google/profile';
import { businessProfiles, profileSuggestions } from '@/lib/db/schema';
import { prefillProfile } from '@/lib/onboarding-ai/prefill';
import {
  GoogleOAuthError, SERVICE_KEYS, exchangeCode, fetchGoogleIdentity, googleCredentials, grantedServices, provisionFiles, redirectUri,
  verifyGoogleSignInCookie, verifyOAuthCookie,
} from '@/lib/google/oauth';
import { authenticateGoogleIdentity, GoogleSignInAccountError } from '@/lib/google/sign-in-account';
import { GOOGLE_SIGN_IN_COOKIE, OAUTH_COOKIE, RETURN_PATH, appUrl, currentOwner } from '@/lib/google/session';
import { origineRetourPortail } from '@/lib/network';

export const dynamic = 'force-dynamic';

const sameText = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Nom et photo du compte Google, retenus après la réponse (jamais bloquant, jamais d'erreur affichée). */
function rememberProfile(userId: number, accessToken: string) {
  after(async () => {
    const profile = await fetchGoogleProfile(accessToken);
    if (profile) await saveGoogleProfile(userId, profile).catch(() => undefined);
  });
}

/**
 * Retour de « Continuer avec Google » (identité seule). Le titulaire d'un espace qui n'a pas encore de liaison Google
 * complète part aussitôt autoriser toutes les applications, avec le compte qu'il vient de choisir : tout est relié
 * sans autre clic. Une fois la liaison complète, les connexions suivantes ne montrent plus d'écran d'autorisation.
 */
async function finishGoogleSignIn(request: NextRequest, cookie: string) {
  const saved = await verifyGoogleSignInCookie(cookie);
  // Partie du portail unifié : on y revient (accueil, ou page de connexion en cas d'échec), origine revérifiée ici.
  const portail = origineRetourPortail({ referer: saved?.retour });
  const vers = (chemin: string) => (portail ? `${portail}${chemin}` : appUrl(chemin));
  const back = (code: string) => {
    const response = NextResponse.redirect(vers(`/connexion?googleAuth=${code}`));
    response.cookies.delete({ name: GOOGLE_SIGN_IN_COOKIE, path: '/api/google' });
    return response;
  };
  const params = request.nextUrl.searchParams;
  if (params.get('error')) return back(params.get('error') === 'access_denied' ? 'annule' : 'erreur');
  const code = params.get('code');
  const state = params.get('state');
  if (!code || !state || !saved || !sameText(state, saved.nonce)) return back('erreur');
  const credentials = googleCredentials();
  if (!credentials) return back('non_configure');

  try {
    const tokens = await exchangeCode({ code, verifier: saved.verifier, ...credentials, redirectUri: redirectUri(process.env.BASE_URL || 'http://localhost:3000') });
    const identity = await fetchGoogleIdentity(tokens.accessToken);
    if (tokens.email && tokens.email.trim().toLowerCase() !== identity.email) return back('erreur');
    const account = await authenticateGoogleIdentity(identity);

    // Remplace la session d'un autre compte ouvert dans ce navigateur (changement de compte Google), y compris celle
    // de Better Auth. Next applique ces témoins à la redirection renvoyée ci-dessous.
    await openSession(account.user);
    // Drive déjà accordé à Aumatly : la photo du compte Google remplace les initiales en bas du menu.
    if (grantedServices(tokens.scope).includes('drive')) rememberProfile(account.user.id, tokens.accessToken);

    let response: NextResponse | null = null;
    if (account.role === 'owner') {
      const linked = await db.select({ kind: destinations.kind, config: destinations.config }).from(destinations)
        .where(and(eq(destinations.teamId, account.team.id), eq(destinations.kind, 'google'), eq(destinations.enabled, true)));
      const complete = linked.some((row) => isOAuthGoogle(row.kind, row.config) && googleLinkComplete(row.config));
      if (!complete) response = await googleLinkResponse({ userId: account.user.id, teamId: account.team.id, loginHint: identity.email });
    }
    response ??= NextResponse.redirect(vers(portail ? '/accueil' : '/dashboard'));
    response.cookies.delete({ name: GOOGLE_SIGN_IN_COOKIE, path: '/api/google' });
    return response;
  } catch (error) {
    // Jamais de corps de réponse ni de jeton dans les journaux : seulement le code d'erreur.
    const code = error instanceof GoogleOAuthError || error instanceof GoogleSignInAccountError ? error.code : 'erreur inattendue';
    console.error('Connexion Google', code);
    if (error instanceof GoogleSignInAccountError) return back(error.code === 'account_disabled' ? 'compte_desactive' : 'email_conflict');
    return back('erreur');
  }
}

/**
 * Retour de l'autorisation des applications : vérifie l'état, échange le code, enregistre la liaison (jeton chiffré)
 * avec tout ce que Google a accordé, puis met chaque application en route sans autre clic : tableur et document
 * Aumatly créés, tri Gmail lancé, index Drive rempli. Revient ensuite à Connexions.
 */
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
    // Ce que Google a réellement accordé (le titulaire peut décocher une application sur l'écran de Google).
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
    const gmailHistory = saved.gmailHistory === 'all' || existing?.config.gmailHistory === 'all' ? 'all' : 'recent';
    // Toutes les applications ont été demandées (lib/google/link.ts) : la liaison est complète, même si le titulaire
    // en a décoché une sur l'écran de Google.
    const fullConsent = SERVICE_KEYS.every((service) => saved.services.includes(service));
    const config = buildGoogleConfig({ email: identity.email, refreshToken: tokens.refreshToken, services, gmailHistory, fullConsent, ...files });
    let destinationId = existing?.id;
    if (existing) await db.update(destinations).set({ config, enabled: true }).where(and(eq(destinations.id, existing.id), eq(destinations.teamId, owner.team.id)));
    else destinationId = (await db.insert(destinations).values({ teamId: owner.team.id, kind: 'google', label: `Google — ${identity.email}`.slice(0, 100), config }).returning({ id: destinations.id }))[0]?.id;
    // Gmail accordé : le tri démarre tout de suite, sans autre clic.
    if (services.includes('gmail') && destinationId) await startMailboxSorting(owner.team.id, destinationId, (task) => after(task));
    // Fiche d'activité encore vide : Aumatly la rassemble pendant le retour dans l'application (signature et adresse Gmail,
    // e-mails envoyés, tarifs ; l'IA complète si elle est configurée). Le prestataire validera en une fois.
    if (services.includes('gmail')) {
      const team = owner.team;
      const [[profile], [suggestion]] = await Promise.all([
        db.select({ trade: businessProfiles.trade, offers: businessProfiles.offers }).from(businessProfiles).where(eq(businessProfiles.teamId, team.id)).limit(1),
        db.select({ status: profileSuggestions.status }).from(profileSuggestions).where(eq(profileSuggestions.teamId, team.id)).limit(1),
      ]);
      if (!profile?.trade?.trim() && !profile?.offers?.trim() && !suggestion) {
        after(() => prefillProfile(team.id, team.name, `auto:mise-en-place:${team.id}`).then(() => undefined));
      }
    }
    // Drive accordé : l'index des fichiers se remplit en arrière-plan, la page Fichiers est prête à l'ouverture, et la
    // photo du compte Google remplace les initiales en bas du menu.
    if (services.includes('drive')) {
      const teamId = owner.team.id;
      after(() => syncDriveIndex(teamId, { full: true }).then(() => undefined, () => console.error('Index Drive', 'première synchronisation impossible')));
      rememberProfile(owner.user.id, tokens.accessToken);
    }
    revalidatePath(RETURN_PATH);
    return back(files.errors.length ? 'partiel' : services.includes('gmail') ? 'tri' : 'ok');
  } catch (error) {
    // Jamais de corps de réponse ni de jeton dans les journaux : seulement le code d'erreur.
    console.error('Liaison Google', error instanceof GoogleOAuthError ? error.code : 'erreur inattendue');
    return back('erreur');
  }
}
