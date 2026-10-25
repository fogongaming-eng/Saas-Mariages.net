import { timingSafeEqual } from 'node:crypto';
import { and, count, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { after, NextRequest, NextResponse } from 'next/server';
import { pollGmailDestination } from '@/lib/google/gmail-sync';
import { backfillOpenLeads } from '@/lib/google/backfill';
import { db } from '@/lib/db/drizzle';
import { destinations } from '@/lib/db/schema';
import { buildGoogleConfig, isOAuthGoogle } from '@/lib/google/destination';
import { GoogleOAuthError, exchangeCode, googleCredentials, grantedServices, provisionFiles, redirectUri, verifyOAuthCookie } from '@/lib/google/oauth';
import { OAUTH_COOKIE, RETURN_PATH, appUrl, currentOwner } from '@/lib/google/session';
import { siteUrl } from '@/lib/http/site';

export const dynamic = 'force-dynamic';

const sameText = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Retour de Google : vérifie l'état, échange le code, crée la destination (jeton chiffré) puis revient à Connexions. */
export async function GET(request: NextRequest) {
  let returnTo = RETURN_PATH;
  const back = (code: string) => {
    const response = NextResponse.redirect(appUrl(`${returnTo}${returnTo.includes('?') ? '&' : '?'}google=${code}`));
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
  if (saved?.next) returnTo = saved.next;
  // Anti-falsification : l'état doit correspondre au cookie, à la session et à l'équipe de départ.
  if (!code || !state || !saved || !sameText(state, saved.nonce) || saved.uid !== owner.user.id || saved.tid !== owner.team.id) return back('erreur');
  const credentials = googleCredentials();
  if (!credentials) return back('non_configure');

  try {
    const tokens = await exchangeCode({ code, verifier: saved.verifier, ...credentials, redirectUri: redirectUri(siteUrl()) });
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
    const config = buildGoogleConfig({ email: tokens.email, refreshToken: tokens.refreshToken, services, ...files });
    // Reconnexion : on garde la position de relève Gmail (pas de doublons).
    if (existing?.config.gmailCursor) config.gmailCursor = existing.config.gmailCursor;
    const [stored] = existing
      ? await db.update(destinations).set({ config, enabled: true }).where(eq(destinations.id, existing.id)).returning()
      : await db.insert(destinations).values({ teamId: owner.team.id, kind: 'google', label: `Google — ${tokens.email}`.slice(0, 100), config }).returning();
    // Juste après la liaison, sans rien demander de plus au prestataire :
    // 1. les demandes Mariages.net des 14 derniers jours sont récupérées ;
    // 2. les demandes déjà en cours rejoignent l'agenda et le tableur.
    if (stored) after(async () => {
      if (services.includes('gmail')) await pollGmailDestination(stored);
      await backfillOpenLeads(owner.team);
    });
    revalidatePath(RETURN_PATH);
    return back(files.errors.length ? 'partiel' : 'ok');
  } catch (error) {
    // Jamais de corps de réponse ni de jeton dans les journaux : seulement le code d'erreur.
    console.error('Liaison Google', error instanceof GoogleOAuthError ? error.code : 'erreur inattendue');
    return back('erreur');
  }
}
