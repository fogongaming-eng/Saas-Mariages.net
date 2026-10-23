import { timingSafeEqual } from 'node:crypto';
import { and, count, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db/drizzle';
import { destinations } from '@/lib/db/schema';
import { appUrl, currentOwner, RETURN_PATH } from '@/lib/google/session';
import {
  DISCORD_STATE_COOKIE, discordConfigured, discordGuildCandidatesOf, discordRedirectUri, exchangeDiscordCode,
  exchangeDiscordGuilds, isDiscordBot, verifyDiscordState,
} from '@/lib/messaging/discord';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Retour OAuth : recense les salons autorisés et ouvre l'écran de routage dans Aumatly. */
export async function GET(request: NextRequest) {
  const back = (code: string, destinationId?: number) => {
    const query = new URLSearchParams({ discord: code });
    if (destinationId) query.set('destination', String(destinationId));
    const response = NextResponse.redirect(appUrl(`${RETURN_PATH}?${query.toString()}#connexions`));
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
    if (saved.flow === 'discover') {
      const guilds = await exchangeDiscordGuilds({
        code,
        redirectUri: discordRedirectUri(process.env.BASE_URL || 'http://localhost:3000'),
      });
      if (guilds.length === 0) return back('aucun_serveur');

      const pending = (await db.select().from(destinations)
        .where(and(eq(destinations.teamId, owner.team.id), eq(destinations.kind, 'discord'))))
        .find((row) => isDiscordBot(row.kind, row.config) && row.config.setupStatus === 'choose_guild');
      if (!pending) {
        const [{ value }] = await db.select({ value: count() }).from(destinations).where(eq(destinations.teamId, owner.team.id));
        if (value >= 8) return back('limite');
      }
      const config = {
        ...(pending?.config ?? {}),
        mode: 'bot',
        guildCandidates: JSON.stringify(guilds),
        guildInventory: '[]',
        eventRoutes: '{}',
        setupStatus: 'choose_guild',
      };
      let destinationId: number;
      if (pending) {
        const [updated] = await db.update(destinations).set({
          label: 'Discord — Choisir un serveur',
          config,
          enabled: false,
        }).where(and(eq(destinations.id, pending.id), eq(destinations.teamId, owner.team.id))).returning({ id: destinations.id });
        if (!updated) throw new Error('La préparation Discord n’existe plus dans cet espace.');
        destinationId = updated.id;
      } else {
        const [created] = await db.insert(destinations).values({
          teamId: owner.team.id, kind: 'discord', label: 'Discord — Choisir un serveur', config, enabled: false,
        }).returning({ id: destinations.id });
        destinationId = created!.id;
      }
      revalidatePath(RETURN_PATH);
      return back('serveurs', destinationId);
    }

    if (saved.flow === 'install') {
      if (!saved.destinationId || !saved.guildId) return back('erreur');
      const { guildId, guildName } = await exchangeDiscordCode({
        code,
        redirectUri: discordRedirectUri(process.env.BASE_URL || 'http://localhost:3000'),
      });
      if (guildId !== saved.guildId) throw new Error('Discord a renvoyé un serveur différent de celui choisi.');
      const [pending] = await db.select().from(destinations).where(and(
        eq(destinations.id, saved.destinationId),
        eq(destinations.teamId, owner.team.id),
        eq(destinations.kind, 'discord'),
      )).limit(1);
      if (!pending || pending.config.setupStatus !== 'choose_guild'
        || !discordGuildCandidatesOf(pending.config).some((guild) => guild.id === guildId)) {
        throw new Error('Le serveur choisi n’est plus autorisé pour cette connexion.');
      }
      const existing = (await db.select().from(destinations).where(and(
        eq(destinations.teamId, owner.team.id),
        eq(destinations.kind, 'discord'),
      ))).find((row) => row.id !== pending.id && isDiscordBot(row.kind, row.config) && row.config.guildId === guildId);
      let destinationId = pending.id;
      if (existing) {
        const [updated] = await db.update(destinations).set({
          label: `Discord — ${guildName}`.slice(0, 100),
          config: { ...existing.config, guildName, setupStatus: 'analyzing' },
          enabled: true,
        }).where(and(eq(destinations.id, existing.id), eq(destinations.teamId, owner.team.id))).returning({ id: destinations.id });
        if (!updated) throw new Error('La connexion Discord existante n’existe plus dans cet espace.');
        await db.delete(destinations).where(and(
          eq(destinations.id, pending.id),
          eq(destinations.teamId, owner.team.id),
        ));
        destinationId = updated.id;
      } else {
        const [updated] = await db.update(destinations).set({
          label: `Discord — ${guildName}`.slice(0, 100),
          config: {
            ...pending.config,
            guildId,
            guildName,
            guildCandidates: '[]',
            setupStatus: 'analyzing',
          },
          enabled: true,
        }).where(and(eq(destinations.id, pending.id), eq(destinations.teamId, owner.team.id))).returning({ id: destinations.id });
        if (!updated) throw new Error('La connexion Discord n’existe plus dans cet espace.');
        destinationId = updated.id;
      }
      revalidatePath(RETURN_PATH);
      return back('analyser', destinationId);
    }

    const { guildId, guildName } = await exchangeDiscordCode({ code, redirectUri: discordRedirectUri(process.env.BASE_URL || 'http://localhost:3000') });
    const existing = (await db.select().from(destinations).where(and(eq(destinations.teamId, owner.team.id), eq(destinations.kind, 'discord'))))
      .find((row) => isDiscordBot(row.kind, row.config) && row.config.guildId === guildId);
    if (!existing) {
      const [{ value }] = await db.select({ value: count() }).from(destinations).where(eq(destinations.teamId, owner.team.id));
      if (value >= 8) return back('limite');
    }
    const config = {
      ...(existing?.config ?? {}),
      mode: 'bot',
      guildId,
      guildName,
      guildInventory: existing?.config.guildInventory ?? '[]',
      eventRoutes: existing?.config.eventRoutes ?? '{}',
      setupStatus: 'analyzing',
    };
    let destinationId: number;
    if (existing) {
      const [updated] = await db.update(destinations).set({ config, enabled: true })
        .where(and(eq(destinations.id, existing.id), eq(destinations.teamId, owner.team.id))).returning({ id: destinations.id });
      if (!updated) throw new Error('La connexion Discord n’existe plus dans cet espace.');
      destinationId = updated.id;
    } else {
      const [created] = await db.insert(destinations).values({ teamId: owner.team.id, kind: 'discord', label: `Discord — ${guildName}`.slice(0, 100), config })
        .returning({ id: destinations.id });
      destinationId = created!.id;
    }
    revalidatePath(RETURN_PATH);
    return back('analyser', destinationId);
  } catch (error) {
    console.error('Liaison Discord', error instanceof Error ? error.message : 'erreur');
    return back('erreur');
  }
}
