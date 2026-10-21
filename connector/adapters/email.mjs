import { buildMessage } from '../format.mjs';
import { postJson } from './http.mjs';
export const kind = 'email';
// Récapitulatif par e-mail (Resend : 3 000 e-mails/mois gratuits).
export async function send(event, config) {
  const { apiKey, from, to } = config || {};
  const ok = (v) => /^[^\s@<>]+@[^\s@<>]+\.\w+$/.test(String(v || '').replace(/^.*<(.+)>$/, '$1'));
  if (!apiKey || !ok(from) || !ok(to)) return { ok: false, error: 'Configuration e-mail invalide' };
  const { title, text } = buildMessage(event);
  return postJson('https://api.resend.com/emails', { from, to: [to], subject: title.slice(0, 200), text }, 'Resend', { Authorization: `Bearer ${apiKey}` });
}
