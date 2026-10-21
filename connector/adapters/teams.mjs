import { buildMessage } from '../format.mjs';
import { postJson } from './http.mjs';
export const kind = 'teams';
export async function send(event, config) {
  const url = String(config?.webhookUrl || '');
  if (!/^https:\/\/[\w.-]+\.(webhook\.office\.com|logic\.azure\.com|powerplatform\.com|office\.com)\//i.test(url)) return { ok: false, error: 'Configuration Teams invalide' };
  const { title, text } = buildMessage(event);
  return postJson(url, { '@type': 'MessageCard', '@context': 'http://schema.org/extensions', summary: title, title, text: text.slice(0, 3500).replace(/\n/g, '<br>') }, 'Teams');
}
