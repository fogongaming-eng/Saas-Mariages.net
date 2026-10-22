/**
 * Au moment d'envoyer un événement : pour les robots Aumatly (Telegram, Discord), choisit le bon salon,
 * saute les types que le prestataire a coupés, et ajoute le jeton du robot (lu dans l'environnement, jamais en base).
 */
import { channelForEvent } from './channels';
import { channelsOf, isDiscordBot, webhooksOf } from './discord';
import { enabledTypes, isTelegramBot, topicsOf } from './telegram';

type Env = Record<string, string | undefined>;
type Config = Record<string, string>;

/** `null` : ne pas envoyer cet événement à cette destination. */
export function routeBotDestination(kind: string, config: Config, eventType: string, env: Env = process.env): { config: Config } | null | undefined {
  const channel = channelForEvent(eventType);
  const channelKey = channel?.key;
  const outboundKey = channelKey && channelKey !== 'consignes' ? channelKey : null;
  if (isTelegramBot(kind, config)) {
    if (!env.TELEGRAM_BOT_TOKEN) return null;
    if (outboundKey && !enabledTypes(config).includes(outboundKey)) return null;
    const out: Config = { botToken: env.TELEGRAM_BOT_TOKEN, chatId: config.chatId! };
    const thread = outboundKey ? topicsOf(config)[outboundKey] : undefined;
    if (thread) out.threadId = String(thread);
    return { config: out };
  }
  if (isDiscordBot(kind, config)) {
    const channels = channelsOf(config);
    const channelId = (outboundKey && channels[outboundKey]) || channels.demandes;
    if (!channelId) return null;
    if (config.webhooksEnc) {
      const webhooks = webhooksOf(config, env.AUTH_SECRET);
      if (!webhooks) return null;
      const webhookUrl = (outboundKey && webhooks[outboundKey]) || webhooks.demandes;
      return webhookUrl ? { config: { webhookUrl } } : null;
    }
    if (!env.DISCORD_BOT_TOKEN) return null;
    return { config: { botToken: env.DISCORD_BOT_TOKEN, channelId } };
  }
  return undefined; // pas un robot Aumatly : configuration inchangée
}
