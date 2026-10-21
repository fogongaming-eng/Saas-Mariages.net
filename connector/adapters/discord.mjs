import { buildMessage } from '../format.mjs';

export const kind = 'discord';

export async function send(event, config) {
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
