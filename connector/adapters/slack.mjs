import { buildMessage } from '../format.mjs';
import { postJson } from './http.mjs';
export const kind = 'slack';
export async function send(event, config) {
  const url = String(config?.webhookUrl || '');
  if (!/^https:\/\/hooks\.slack\.com\/services\/[\w/]+$/.test(url)) return { ok: false, error: 'Configuration Slack invalide' };
  const { title, text } = buildMessage(event);
  return postJson(url, { text: `*${title}*\n${text}`.slice(0, 3500) }, 'Slack');
}
