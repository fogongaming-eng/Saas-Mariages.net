import { buildMessage } from '../format.mjs';
import { request } from './http.mjs';
export const kind = 'ntfy';
// ntfy.sh : notifications push gratuites sur téléphone, sans compte (l'application ntfy suffit).
export async function send(event, config) {
  const topic = String(config?.topic || '');
  const server = String(config?.server || 'https://ntfy.sh').replace(/\/$/, '');
  if (!/^[\w-]{6,64}$/.test(topic) || !/^https:\/\//.test(server)) return { ok: false, error: 'Configuration ntfy invalide' };
  const { title, text } = buildMessage(event);
  return request(`${server}/${topic}`, { method: 'POST', headers: { Title: encodeURIComponent(title).slice(0, 200), 'Content-Type': 'text/plain; charset=utf-8' }, body: text.slice(0, 3500) }, 'ntfy');
}
