import { buildMessage } from '../format.mjs';

export const kind = 'discord';

export async function send(event, config) {
  // Robot Aumatly (liaison en un clic) : message posté par le robot dans le salon du type d'événement.
  if (config && config.botToken && config.channelId) return sendAsBot(event, config);
  const { webhookUrl } = config || {};
  if (!webhookUrl || !/^https:\/\/(discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+$/.test(webhookUrl)) {
    return { ok: false, error: 'URL de webhook Discord invalide' };
  }

  const { title, text } = buildMessage(event);
  const message = { username: 'Aumatly', content: `**${title}**\n${text}`.slice(0, 1900) };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);

  try {
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(message),
      signal: controller.signal
    });
    return response.ok ? { ok: true } : { ok: false, error: `Discord a répondu ${response.status}` };
  } catch (error) {
    return { ok: false, error: "Échec de l'envoi" };
  } finally {
    clearTimeout(timeoutId);
  }
}

async function sendAsBot(event, config) {
  if (!/^\d{5,25}$/.test(String(config.channelId))) return { ok: false, error: 'Salon Discord invalide' };
  const { title, text } = buildMessage(event);
  try {
    const response = await fetch(`https://discord.com/api/v10/channels/${config.channelId}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bot ${config.botToken}` },
      body: JSON.stringify({ content: `**${title}**\n${text}`.slice(0, 1900), allowed_mentions: { parse: [] } }),
      signal: AbortSignal.timeout(10000),
    });
    return response.ok ? { ok: true } : { ok: false, error: `Discord a répondu ${response.status}` };
  } catch {
    return { ok: false, error: "Échec de l'envoi" };
  }
}
