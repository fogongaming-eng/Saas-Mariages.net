'use server';

import { and, count, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db/drizzle';
import { destinations } from '@/lib/db/schema';
import { checkDestination, KIND_LABELS, type DestinationKind } from '@/lib/connector/destinations';
import { protectDestinationConfig } from '@/lib/connector/secret-config';
import { sendTestEvent } from '@/lib/connector/notify';
import { decryptSecret } from '@/lib/google/crypto';
import { connectorConfig, isOAuthGoogle } from '@/lib/google/destination';
import { revokeToken } from '@/lib/google/oauth';
import { requireTeam } from '@/lib/team';
import {
  configureGuildRoutes, deleteChannelWebhooks, discordApi, inspectGuild, isDiscordBot,
  managedDiscordWebhooksOf, protectDiscordChannelWebhooks, type DiscordGuildChannel,
} from '@/lib/messaging/discord';
import { createTelegramLink, isTelegramBot, linkStatus, telegramApi, telegramConfigured } from '@/lib/messaging/telegram';

export type DestinationState = { error?: string; success?: string };

export async function addDestinationAction(_: DestinationState, formData: FormData): Promise<DestinationState> {
  const { team, role } = await requireTeam();
  if (role !== 'owner') return { error: 'Seul un propriétaire peut modifier les destinations.' };
  const kind = String(formData.get('kind') ?? '');
  const checked = checkDestination(kind, Object.fromEntries(formData));
  if (!checked.ok) return { error: checked.error };
  const [{ value }] = await db.select({ value: count() }).from(destinations).where(eq(destinations.teamId, team.id));
  if (value >= 8) return { error: 'Huit destinations au maximum.' };
  const label = String(formData.get('label') ?? '').trim().slice(0, 100) || `${KIND_LABELS[kind as DestinationKind]} — ${checked.hint}`;
  const safeConfig = protectDestinationConfig(kind, checked.config);
  const [created] = await db.insert(destinations).values({ teamId: team.id, kind, label, config: safeConfig }).returning();
  revalidatePath('/dashboard/automatisations');
  const resolved = connectorConfig(kind, safeConfig);
  if (resolved.broken) return { success: 'Destination ajoutée.', error: 'Impossible de déchiffrer la configuration secrète.' };
  const test = await sendTestEvent(team, { id: created.id, kind, config: resolved.config });
  if (!test.ok) return { success: 'Destination ajoutée.', error: `Connexion enregistrée, mais le test a échoué : ${test.error}` };
  const result = test.results.find((item) => item.id === created.id);
  return result?.ok ? { success: 'Destination ajoutée — un message de test vient d’être envoyé.' } : { success: 'Destination ajoutée.', error: `Connexion enregistrée, mais le test a échoué : ${result?.error ?? 'erreur inconnue'}` };
}

async function ownDestination(formData: FormData) {
  const { team, role } = await requireTeam();
  const id = Number(formData.get('id'));
  if (role !== 'owner' || !Number.isInteger(id)) return null;
  const [row] = await db.select().from(destinations).where(and(eq(destinations.id, id), eq(destinations.teamId, team.id))).limit(1);
  return row ? { team, row } : null;
}

export async function removeDestinationAction(formData: FormData) {
  const own = await ownDestination(formData);
  if (own) {
    // Google « en un clic » : l'accès est d'abord retiré chez Google, puis le jeton est supprimé.
    if (isOAuthGoogle(own.row.kind, own.row.config) && own.row.config.refreshTokenEnc) {
      const token = decryptSecret(own.row.config.refreshTokenEnc);
      if (token) await revokeToken(token);
    }
    // Robots Aumatly : ils retirent leurs webhooks Discord ou quittent le groupe Telegram.
    if (isDiscordBot(own.row.kind, own.row.config) && (own.row.config.webhooksEnc || own.row.config.channelWebhooksEnc) && !process.env.DISCORD_BOT_TOKEN) {
      throw new Error('Le robot Discord est indisponible ; la connexion est conservée pour éviter des webhooks orphelins.');
    }
    if (isDiscordBot(own.row.kind, own.row.config) && process.env.DISCORD_BOT_TOKEN && own.row.config.guildId) {
      const webhooks = managedDiscordWebhooksOf(own.row.config);
      if (!webhooks) throw new Error('Les webhooks Discord ne peuvent pas être déchiffrés ; la connexion est conservée pour éviter des webhooks orphelins.');
      await deleteChannelWebhooks(discordApi(process.env.DISCORD_BOT_TOKEN), webhooks);
    }

    if (isTelegramBot(own.row.kind, own.row.config) && telegramConfigured()) {
      const api = telegramApi(process.env.TELEGRAM_BOT_TOKEN!);
      await api('sendMessage', { chat_id: own.row.config.chatId, text: 'Aumatly n’est plus relié à cette discussion. À bientôt.' }).catch(() => undefined);
      if (own.row.config.chatType !== 'private') await api('leaveChat', { chat_id: own.row.config.chatId }).catch(() => undefined);
    }
    await db.delete(destinations).where(and(eq(destinations.id, own.row.id), eq(destinations.teamId, own.team.id)));
  }
  revalidatePath('/dashboard/automatisations');
}

export async function toggleDestinationAction(formData: FormData) {
  const own = await ownDestination(formData);
  if (own) await db.update(destinations).set({ enabled: !own.row.enabled }).where(and(eq(destinations.id, own.row.id), eq(destinations.teamId, own.team.id)));
  revalidatePath('/dashboard/automatisations');
}

export async function configureDiscordRoutesAction(_: DestinationState, formData: FormData): Promise<DestinationState> {
  const own = await ownDestination(formData);
  if (!own || !isDiscordBot(own.row.kind, own.row.config) || !own.row.config.guildId) {
    return { error: 'Connexion Discord introuvable.' };
  }
  if (!process.env.DISCORD_BOT_TOKEN) return { error: 'Le robot Discord est indisponible sur ce serveur.' };

  let parsed: unknown;
  try {
    parsed = JSON.parse(String(formData.get('routes') ?? ''));
  } catch {
    return { error: 'La sélection des salons est invalide.' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { error: 'La sélection des salons est invalide.' };
  const routes = Object.fromEntries(Object.entries(parsed)
    .filter(([, channelId]) => channelId !== '')
    .map(([event, channelId]) => [event, String(channelId)]));

  const previousWebhooks = managedDiscordWebhooksOf(own.row.config);
  if (!previousWebhooks) return { error: 'Les webhooks Discord enregistrés sont illisibles. La configuration est conservée.' };

  try {
    const api = discordApi(process.env.DISCORD_BOT_TOKEN);
    const configured = await configureGuildRoutes(
      api,
      own.row.config.guildId,
      routes,
      previousWebhooks,
      `Aumatly ${own.row.id}`,
    );
    const config = {
      ...own.row.config,
      guildInventory: JSON.stringify(configured.inventory),
      eventRoutes: JSON.stringify(configured.routes),
      channelWebhooksEnc: protectDiscordChannelWebhooks(configured.webhooks),
      setupStatus: 'ready',
    };
    try {
      const [saved] = await db.update(destinations).set({ config, enabled: true })
        .where(and(eq(destinations.id, own.row.id), eq(destinations.teamId, own.team.id)))
        .returning({ id: destinations.id });
      if (!saved) throw new Error('La connexion Discord n’existe plus dans cet espace.');
    } catch (error) {
      try {
        await deleteChannelWebhooks(api, configured.createdWebhooks);
      } catch (cleanupError) {
        const detail = cleanupError instanceof Error ? cleanupError.message : 'erreur inconnue';
        throw new Error(`L’enregistrement a échoué et certains nouveaux webhooks n’ont pas pu être nettoyés : ${detail}`);
      }
      throw error;
    }
    const obsolete = Object.fromEntries(Object.entries(previousWebhooks)
      .filter(([channelId, url]) => configured.webhooks[channelId] !== url));
    let cleanupWarning: string | undefined;
    try {
      await deleteChannelWebhooks(api, obsolete);
    } catch (error) {
      cleanupWarning = `La cartographie est enregistrée, mais d’anciens webhooks n’ont pas pu être supprimés : ${error instanceof Error ? error.message : 'erreur inconnue'}`;
    }
    revalidatePath('/dashboard/automatisations');
    return {
      success: 'Les salons Discord sont configurés. Les prochains événements suivront cette cartographie.',
      ...(cleanupWarning ? { error: cleanupWarning } : {}),
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Impossible de configurer les salons Discord.' };
  }
}

export async function inspectDiscordGuildAction(destinationId: number): Promise<{ channels?: DiscordGuildChannel[]; error?: string }> {
  const { team, role } = await requireTeam();
  if (role !== 'owner' || !Number.isInteger(destinationId)) return { error: 'Seul le propriétaire peut configurer cette connexion.' };
  if (!process.env.DISCORD_BOT_TOKEN) return { error: 'Le robot Discord est indisponible sur ce serveur.' };
  const [row] = await db.select().from(destinations).where(and(eq(destinations.id, destinationId), eq(destinations.teamId, team.id))).limit(1);
  if (!row || !isDiscordBot(row.kind, row.config) || !row.config.guildId) return { error: 'Connexion Discord introuvable.' };

  try {
    const channels = await inspectGuild(discordApi(process.env.DISCORD_BOT_TOKEN), row.config.guildId);
    if (!channels.length) return { error: 'Aucun salon texte accessible. Vérifiez que le robot peut voir les salons de ce serveur.' };
    await db.update(destinations).set({
      config: { ...row.config, guildInventory: JSON.stringify(channels), setupStatus: row.config.setupStatus === 'ready' ? 'ready' : 'needs_setup' },
    }).where(and(eq(destinations.id, row.id), eq(destinations.teamId, team.id)));
    revalidatePath('/dashboard/automatisations');
    return { channels };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Impossible de cartographier ce serveur Discord.' };
  }
}

export async function testDestinationAction(_: DestinationState, formData: FormData): Promise<DestinationState> {
  const own = await ownDestination(formData);
  if (!own) return { error: 'Destination introuvable.' };
  const test = await sendTestEvent(own.team, own.row);
  if (!test.ok) return { error: test.error };
  const result = test.results.find((item) => item.id === own.row.id);
  return result?.ok ? { success: 'Message de test envoyé.' } : { error: result?.error ?? 'Échec de l’envoi.' };
}

// ── Telegram en un clic ─────────────────────────────────────────────────────────────

export type TelegramLinkState = { error?: string; linkId?: number; privateUrl?: string; groupUrl?: string };

export async function createTelegramLinkAction(): Promise<TelegramLinkState> {
  const { team, role } = await requireTeam();
  if (role !== 'owner') return { error: 'Seul un propriétaire peut ajouter une connexion.' };
  if (!telegramConfigured()) return { error: 'not_configured' };
  const [{ value }] = await db.select({ value: count() }).from(destinations).where(eq(destinations.teamId, team.id));
  if (value >= 8) return { error: 'Huit connexions au maximum.' };
  return createTelegramLink(db, team.id);
}

export async function telegramLinkStatusAction(linkId: number) {
  const { team } = await requireTeam();
  if (!Number.isInteger(linkId)) return { status: 'unknown' as const };
  const status = await linkStatus(db, team.id, linkId);
  if (status.status === 'linked') revalidatePath('/dashboard/automatisations');
  return status;
}
