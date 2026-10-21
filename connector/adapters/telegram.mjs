import { buildMessage } from '../format.mjs';

export const kind = 'telegram';

export async function send(event, config) {
  const { botToken, chatId } = config || {};
  if (!/^(\d+):[\w-]+$/.test(String(botToken || '')) || !chatId) {
    return { ok: false, error: 'Configuration Telegram invalide' };
  }

  const { title, text } = buildMessage(event);
  const message = `${title}\n${text}`;
  const truncatedMessage = message.slice(0, 4000);

  const controller = new AbortController();
  const signal = controller.signal;
  const timeoutId = setTimeout(() => controller.abort(), 10000);

  try {
    const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: String(chatId), text: truncatedMessage, disable_web_page_preview: true }),
      signal,
    });

    if (!response.ok) {
      const status = response.status;
      return { ok: false, error: `Telegram a répondu ${status}` };
    }

    return { ok: true };
  } catch (error) {
    if (error.name === 'AbortError') {
      return { ok: false, error: 'Temps d\'attente dépassé' };
    }
    return { ok: false, error: 'Erreur lors de l\'envoi du message' };
  } finally {
    clearTimeout(timeoutId);
  }
}
