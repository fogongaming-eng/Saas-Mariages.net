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
import { deleteGuildWebhooks, discordApi, isDiscordBot, leaveGuild, webhooksOf } from '@/lib/messaging/discord';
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
    // Robots Aumatly : ils disent au revoir et quittent le serveur ou le groupe.
    if (isDiscordBot(own.row.kind, own.row.config) && own.row.config.webhooksEnc && !process.env.DISCORD_BOT_TOKEN) {
      throw new Error('Le robot Discord est indisponible ; la connexion est conservée pour éviter des webhooks orphelins.');
    }
    if (isDiscordBot(own.row.kind, own.row.config) && process.env.DISCORD_BOT_TOKEN && own.row.config.guildId) {
      const webhooks = webhooksOf(own.row.config);
      if (!webhooks) throw new Error('Les webhooks Discord ne peuvent pas être déchiffrés ; la connexion est conservée pour éviter des webhooks orphelins.');
      await deleteGuildWebhooks(discordApi(process.env.DISCORD_BOT_TOKEN), webhooks);
      const others = (await db.select().from(destinations).where(and(eq(destinations.teamId, own.team.id), eq(destinations.kind, 'discord'))))
        .filter((row) => row.id !== own.row.id && isDiscordBot(row.kind, row.config) && row.config.guildId === own.row.config.guildId);
      if (others.length === 0) await leaveGuild(discordApi(process.env.DISCORD_BOT_TOKEN), own.row.config.guildId);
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
