import { buildMessage } from '../format.mjs';

export const kind = 'telegram';

// Boutons sous le message (Telegram n'accepte que des adresses publiques en https).
function buttons(event) {
  const links = (event && event.links) || {};
  const row = [];
  if (typeof links.lead === 'string' && links.lead.startsWith('https://') && event.type !== 'report.ready') row.push({ text: 'Ouvrir la demande', url: links.lead });
  if (typeof links.generateReply === 'string' && links.generateReply.startsWith('https://') && ['lead.created', 'message.received', 'followup.due'].includes(event.type)) row.push({ text: 'Réponse IA', url: links.generateReply });
  return row.length ? { reply_markup: { inline_keyboard: [row] } } : {};
}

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
      body: JSON.stringify({ chat_id: String(chatId), text: truncatedMessage, disable_web_page_preview: true, ...buttons(event) }),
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
