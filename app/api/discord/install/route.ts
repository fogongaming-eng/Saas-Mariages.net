import { randomBytes } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { cookieSecure } from '@/lib/http/site';
import { db } from '@/lib/db/drizzle';
import { destinations } from '@/lib/db/schema';
import { appUrl, currentOwner, RETURN_PATH } from '@/lib/google/session';
import {
  authorizeUrl, discordConfigured, discordGuildCandidatesOf, discordRedirectUri, DISCORD_STATE_COOKIE, signDiscordState,
} from '@/lib/messaging/discord';

export const dynamic = 'force-dynamic';

/** Installe le bot uniquement sur le serveur choisi par le titulaire dans Aumatly. */
export async function GET(request: NextRequest) {
  const owner = await currentOwner();
  if (owner.status === 'anonymous') return NextResponse.redirect(appUrl('/connexion'));
  if (owner.status === 'forbidden') return NextResponse.redirect(appUrl(`${RETURN_PATH}?discord=refuse`));
  if (!discordConfigured()) return NextResponse.redirect(appUrl(`${RETURN_PATH}?discord=non_configure`));

  const destinationId = Number(request.nextUrl.searchParams.get('destination'));
  const guildId = request.nextUrl.searchParams.get('guild') ?? '';
  if (!Number.isInteger(destinationId) || !/^\d{5,25}$/.test(guildId)) {
    return NextResponse.redirect(appUrl(`${RETURN_PATH}?discord=erreur`));
  }
  const [row] = await db.select().from(destinations)
    .where(and(eq(destinations.id, destinationId), eq(destinations.teamId, owner.team.id), eq(destinations.kind, 'discord')))
    .limit(1);
  if (!row || row.config.mode !== 'bot' || row.config.setupStatus !== 'choose_guild'
    || !discordGuildCandidatesOf(row.config).some((guild) => guild.id === guildId)) {
    return NextResponse.redirect(appUrl(`${RETURN_PATH}?discord=erreur`));
  }

  const nonce = randomBytes(16).toString('base64url');
  const response = NextResponse.redirect(authorizeUrl({
    clientId: process.env.DISCORD_CLIENT_ID!,
    redirectUri: discordRedirectUri(process.env.BASE_URL || 'http://localhost:3000'),
    state: nonce,
    scope: 'bot',
    guildId,
    disableGuildSelect: true,
  }));
  response.cookies.set(DISCORD_STATE_COOKIE, await signDiscordState({
    uid: owner.user.id, tid: owner.team.id, nonce, flow: 'install', destinationId, guildId,
  }), {
    httpOnly: true, secure: cookieSecure(), sameSite: 'lax', path: '/api/discord', maxAge: 600,
  });
  return response;
}
