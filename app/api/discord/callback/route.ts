import { timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { and, count, eq, sql } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { destinations } from '@/lib/db/schema';
import { appUrl, currentOwner } from '@/lib/google/session';
import { exchangeDiscordCode, setupDiscordGuild, verifyDiscordState } from '@/lib/connector/discord-link';

export const dynamic = 'force-dynamic';

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Retour de Discord : vérifie l'état, crée les salons Aumatly, enregistre la connexion. */
export async function GET(request: NextRequest) {
  const back = (code: string) => {
    const response = NextResponse.redirect(appUrl(`/dashboard/automatisations?discord=${code}`));
    response.cookies.delete({ name: 'discord_state', path: '/api/discord' });
    return response;
  };
  const owner = await currentOwner();
  if (owner.status === 'anonymous') return NextResponse.redirect(appUrl('/connexion'));
  if (owner.status === 'forbidden') return back('refuse');
  const params = request.nextUrl.searchParams;
  if (params.get('error')) return back('annule');
  const state = params.get('state') ?? '';
  const cookie = request.cookies.get('discord_state')?.value ?? '';
  const saved = await verifyDiscordState(cookie);
  if (!saved || !state || !same(state, cookie) || saved.uid !== owner.user.id || saved.tid !== owner.team.id) return back('erreur');

  const guild = await exchangeDiscordCode(params.get('code') ?? '', appUrl('/api/discord/callback').toString());
  if (!guild) return back('erreur');
  const webhooks = await setupDiscordGuild(guild.id);
  if (!webhooks) return back('permissions');

  const config = { mode: 'bot', guildId: guild.id, guildName: guild.name, ...webhooks };
  const [existing] = await db.select().from(destinations)
    .where(and(eq(destinations.teamId, owner.team.id), eq(destinations.kind, 'discord'), sql`${destinations.config}->>'guildId' = ${guild.id}`)).limit(1);
  if (existing) {
    await db.update(destinations).set({ config, enabled: true }).where(eq(destinations.id, existing.id));
  } else {
    const [{ value }] = await db.select({ value: count() }).from(destinations).where(eq(destinations.teamId, owner.team.id));
    if (value >= 8) return back('limite');
    await db.insert(destinations).values({ teamId: owner.team.id, kind: 'discord', label: `Discord — ${guild.name}`.slice(0, 100), config });
  }
  return back('ok');
}
