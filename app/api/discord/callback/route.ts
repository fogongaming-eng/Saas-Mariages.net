import { timingSafeEqual } from 'node:crypto';
import { and, count, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db/drizzle';
import { destinations } from '@/lib/db/schema';
import { encryptSecret } from '@/lib/google/crypto';
import { appUrl, currentOwner, RETURN_PATH } from '@/lib/google/session';
import {
  DISCORD_STATE_COOKIE, channelsOf, discordApi, discordConfigured, discordRedirectUri, exchangeDiscordCode, isDiscordBot, setupGuild, verifyDiscordState, webhooksOf,
} from '@/lib/messaging/discord';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Retour de Discord : vérifie l'état, confirme le serveur, puis le robot crée les salons et revient à Connexions. */
export async function GET(request: NextRequest) {
  const back = (code: string) => {
    const response = NextResponse.redirect(appUrl(`${RETURN_PATH}?discord=${code}`));
    response.cookies.delete({ name: DISCORD_STATE_COOKIE, path: '/api/discord' });
    return response;
  };
  const owner = await currentOwner();
  if (owner.status === 'anonymous') return NextResponse.redirect(appUrl('/connexion'));
  if (owner.status === 'forbidden') return back('refuse');
  if (!discordConfigured()) return back('non_configure');

  const params = request.nextUrl.searchParams;
  if (params.get('error')) return back(params.get('error') === 'access_denied' ? 'annule' : 'erreur');
  const code = params.get('code');
  const state = params.get('state');
  const saved = await verifyDiscordState(request.cookies.get(DISCORD_STATE_COOKIE)?.value ?? '');
  if (!code || !state || !saved || !same(state, saved.nonce) || saved.uid !== owner.user.id || saved.tid !== owner.team.id) return back('erreur');

  try {
    const { guildId, guildName } = await exchangeDiscordCode({ code, redirectUri: discordRedirectUri(process.env.BASE_URL || 'http://localhost:3000') });
    const existing = (await db.select().from(destinations).where(and(eq(destinations.teamId, owner.team.id), eq(destinations.kind, 'discord'))))
      .find((row) => isDiscordBot(row.kind, row.config) && row.config.guildId === guildId);
    if (!existing) {
      const [{ value }] = await db.select({ value: count() }).from(destinations).where(eq(destinations.teamId, owner.team.id));
      if (value >= 8) return back('limite');
    }
    const previous = existing ? webhooksOf(existing.config) : {};
    if (!previous) throw new Error('Webhooks Discord illisibles ; reconnectez le serveur après vérification de la clé du serveur.');
    const setup = await setupGuild(
      discordApi(process.env.DISCORD_BOT_TOKEN!),
      guildId,
      owner.team.name,
      existing ? channelsOf(existing.config) : {},
      previous,
    );
    const config = {
      mode: 'bot',
      guildId,
      guildName,
      channels: JSON.stringify(setup.channels),
      webhooksEnc: encryptSecret(JSON.stringify(setup.webhooks)),
    };
    if (existing) await db.update(destinations).set({ config, enabled: true }).where(eq(destinations.id, existing.id));
    else await db.insert(destinations).values({ teamId: owner.team.id, kind: 'discord', label: `Discord — ${guildName}`.slice(0, 100), config });
    revalidatePath(RETURN_PATH);
    return back('ok');
  } catch (error) {
    console.error('Liaison Discord', error instanceof Error ? error.message : 'erreur');
    return back('erreur');
  }
}
