import { buildMessage } from '../format.mjs';
import { request } from './http.mjs';
export const kind = 'sms';
// SMS via Twilio (payant à l'usage, quelques centimes par message).
export async function send(event, config) {
  const { accountSid, authToken, from, to } = config || {};
  if (!/^AC\w{20,}$/.test(String(accountSid || '')) || !authToken || !/^\+\d{8,15}$/.test(String(to || '')) || !from) return { ok: false, error: 'Configuration SMS invalide' };
  const { title, text } = buildMessage(event);
  const body = new URLSearchParams({ To: to, From: from, Body: `${title}\n${text}`.slice(0, 600) });
  return request(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`, { method: 'POST', headers: { Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body }, 'Twilio');
}
