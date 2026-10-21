import { createHmac } from 'node:crypto';
import { buildMessage } from '../format.mjs';

export const kind = 'webhook';

export async function send(event, config) {
  const { url, secret } = config || {};
  if (!url || !(/^https:\/\//.test(url) || /^http:\/\/localhost(:\d+)?(\/|$)/.test(url))) {
    return { ok: false, error: 'URL invalide (https requis)' };
  }

  const { title, text } = buildMessage(event);
  const body = JSON.stringify({ type: event.type, occurredAt: event.occurredAt, title, text, lead: event.lead, links: event.links, draft: event.draft });
  const headers = { 'Content-Type': 'application/json' };
  if (secret) headers['x-signature'] = createHmac('sha256', secret).update(body).digest('hex');

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);

  try {
    const response = await fetch(url, { method: 'POST', headers, body, signal: controller.signal });
    return response.ok ? { ok: true } : { ok: false, error: `Le webhook a répondu ${response.status}` };
  } catch (error) {
    return { ok: false, error: "Échec de l'envoi" };
  } finally {
    clearTimeout(timeoutId);
  }
}
