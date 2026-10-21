import { buildMessage } from '../format.mjs';
import { postJson } from './http.mjs';
export const kind = 'whatsapp';
// WhatsApp Cloud API (Meta). Message libre : valable dans la fenêtre de 24 h après un message reçu du destinataire.
export async function send(event, config) {
  const { accessToken, phoneNumberId, to } = config || {};
  if (!accessToken || !/^\d{6,20}$/.test(String(phoneNumberId || '')) || !/^\d{8,15}$/.test(String(to || ''))) return { ok: false, error: 'Configuration WhatsApp invalide' };
  const { title, text } = buildMessage(event);
  return postJson(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, { messaging_product: 'whatsapp', to: String(to), type: 'text', text: { body: `${title}\n${text}`.slice(0, 3800) } }, 'WhatsApp', { Authorization: `Bearer ${accessToken}` });
}
