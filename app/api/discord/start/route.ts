import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { cookieSecure } from '@/lib/http/site';
import { appUrl, currentOwner, RETURN_PATH } from '@/lib/google/session';
import { DISCORD_STATE_COOKIE, authorizeUrl, discordConfigured, discordRedirectUri, signDiscordState } from '@/lib/messaging/discord';

export const dynamic = 'force-dynamic';

/** « Connecter Discord » : autorise Aumatly à lister les serveurs installables par l'utilisateur. */
export async function GET() {
  const owner = await currentOwner();
  if (owner.status === 'anonymous') return NextResponse.redirect(appUrl('/connexion'));
  if (owner.status === 'forbidden') return NextResponse.redirect(appUrl(`${RETURN_PATH}?discord=refuse`));
  if (!discordConfigured()) return NextResponse.redirect(appUrl(`${RETURN_PATH}?discord=non_configure`));
  const nonce = randomBytes(16).toString('base64url');
  const response = NextResponse.redirect(authorizeUrl({
    clientId: process.env.DISCORD_CLIENT_ID!,
    redirectUri: discordRedirectUri(process.env.BASE_URL || 'http://localhost:3000'),
    state: nonce,
    scope: 'guilds',
  }));
  response.cookies.set(DISCORD_STATE_COOKIE, await signDiscordState({ uid: owner.user.id, tid: owner.team.id, nonce, flow: 'discover' }), {
    httpOnly: true, secure: cookieSecure(), sameSite: 'lax', path: '/api/discord', maxAge: 600,
  });
  return response;
}
