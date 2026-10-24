// Liaisons « en un clic » au nom d'Aumatly : un seul bot Telegram et une seule application Discord
// appartenant à Aumatly (créés une fois par le fondateur). Le jeton du bot reste sur le serveur :
// les destinations ne gardent que l'identifiant de discussion (Telegram) ou les salons (Discord).

export type DiscordChannel = 'demandes' | 'relances' | 'devis' | 'rapports';

/** Salon Discord où ranger chaque type de message. */
export function discordChannelFor(eventType: string): DiscordChannel {
  if (eventType === 'followup.due') return 'relances';
  if (eventType === 'report.ready') return 'rapports';
  if (eventType.startsWith('quote.')) return 'devis';
  return 'demandes';
}

export const DISCORD_CHANNELS: { key: DiscordChannel; name: string; topic: string }[] = [
  { key: 'demandes', name: 'demandes', topic: 'Nouvelles demandes et messages des couples, réponses préparées par Aumatly.' },
  { key: 'relances', name: 'relances', topic: 'Relances à faire : les couples qui n’ont pas répondu.' },
  { key: 'devis', name: 'devis', topic: 'Devis préparés et envoyés.' },
  { key: 'rapports', name: 'rapports', topic: 'Rapport de la semaine : ce qui marche, ce qu’il faut améliorer.' },
];

/** Configuration réellement utilisée pour l'envoi (jeton du bot ajouté au dernier moment). */
export function botConfig(kind: string, config: Record<string, string>, eventType: string, env: Record<string, string | undefined> = process.env): Record<string, string> {
  if (kind === 'telegram' && config.mode === 'bot') {
    return env.TELEGRAM_BOT_TOKEN && config.chatId ? { botToken: env.TELEGRAM_BOT_TOKEN, chatId: config.chatId } : {};
  }
  if (kind === 'discord' && config.mode === 'bot') {
    return { webhookUrl: config[`webhook_${discordChannelFor(eventType)}`] || config.webhook_demandes || '' };
  }
  return config;
}

export const telegramBotReady = (env: Record<string, string | undefined> = process.env) => Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_BOT_USERNAME);
export const discordAppReady = (env: Record<string, string | undefined> = process.env) => Boolean(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET && env.DISCORD_BOT_TOKEN);
