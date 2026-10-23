import { timingSafeEqual } from 'node:crypto';
import { and, count, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { NextRequest, NextResponse, after } from 'next/server';
import { startMailboxSorting } from '@/lib/mailbox/start';
import { db } from '@/lib/db/drizzle';
import { destinations } from '@/lib/db/schema';
import { buildGoogleConfig, isOAuthGoogle } from '@/lib/google/destination';
import { GoogleOAuthError, exchangeCode, googleCredentials, grantedServices, provisionFiles, redirectUri, verifyOAuthCookie } from '@/lib/google/oauth';
import { OAUTH_COOKIE, RETURN_PATH, appUrl, currentOwner } from '@/lib/google/session';

export const dynamic = 'force-dynamic';

const sameText = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Retour de Google : vérifie l'état, échange le code, crée la destination (jeton chiffré) puis revient à Connexions. */
export async function GET(request: NextRequest) {
  const back = (code: string) => {
    const response = NextResponse.redirect(appUrl(`${RETURN_PATH}?google=${code}`));
    response.cookies.delete({ name: OAUTH_COOKIE, path: '/api/google' });
    return response;
  };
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
    const services = grantedServices(tokens.scope);
    if (!tokens.refreshToken || !tokens.email) return back('erreur');
    if (services.length === 0) return back('aucun_service');

    const existing = (await db.select().from(destinations).where(and(eq(destinations.teamId, owner.team.id), eq(destinations.kind, 'google'))))
      .find((row) => isOAuthGoogle(row.kind, row.config) && row.config.email === tokens.email);
    if (!existing) {
      const [{ value }] = await db.select({ value: count() }).from(destinations).where(eq(destinations.teamId, owner.team.id));
      if (value >= 8) return back('limite');
    }
    const files = await provisionFiles(tokens.accessToken, services, { spreadsheetId: existing?.config.spreadsheetId, documentId: existing?.config.documentId });
    const gmailHistory = saved.services.includes('gmail')
      ? saved.gmailHistory ?? 'recent'
      : existing?.config.gmailHistory === 'all' ? 'all' : 'recent';
    const config = buildGoogleConfig({ email: tokens.email, refreshToken: tokens.refreshToken, services, gmailHistory, ...files });
    let destinationId = existing?.id;
    if (existing) await db.update(destinations).set({ config, enabled: true }).where(and(eq(destinations.id, existing.id), eq(destinations.teamId, owner.team.id)));
    else destinationId = (await db.insert(destinations).values({ teamId: owner.team.id, kind: 'google', label: `Google — ${tokens.email}`.slice(0, 100), config }).returning({ id: destinations.id }))[0]?.id;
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
