/**
 * Au moment d'envoyer un événement : pour les robots Aumatly (Telegram, Discord), choisit le bon salon,
 * saute les types que le prestataire a coupés, et ajoute le jeton du robot (lu dans l'environnement, jamais en base).
 */
import { channelForEvent } from './channels';
import { channelsOf, isDiscordBot } from './discord';
import { enabledTypes, isTelegramBot, topicsOf } from './telegram';

type Env = Record<string, string | undefined>;
type Config = Record<string, string>;

/** `null` : ne pas envoyer cet événement à cette destination. */
export function routeBotDestination(kind: string, config: Config, eventType: string, env: Env = process.env): { config: Config } | null | undefined {
  const channel = channelForEvent(eventType);
  if (isTelegramBot(kind, config)) {
    if (!env.TELEGRAM_BOT_TOKEN) return null;
    if (channel && !enabledTypes(config).includes(channel.key)) return null;
    const out: Config = { botToken: env.TELEGRAM_BOT_TOKEN, chatId: config.chatId! };
    const thread = channel ? topicsOf(config)[channel.key] : undefined;
    if (thread) out.threadId = String(thread);
    return { config: out };
  }
  if (isDiscordBot(kind, config)) {
    if (!env.DISCORD_BOT_TOKEN) return null;
    const channels = channelsOf(config);
    const channelId = (channel && channels[channel.key]) || channels.demandes;
    if (!channelId) return null;
    return { config: { botToken: env.DISCORD_BOT_TOKEN, channelId } };
  }
  return undefined; // pas un robot Aumatly : configuration inchangée
}
