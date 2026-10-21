// Validation des destinations saisies par le professionnel (aucun accès réseau, aucun secret affiché).

import { CATALOG } from './catalog';

export const DESTINATION_KINDS = ['discord', 'telegram', 'webhook', 'google', 'slack', 'teams', 'ntfy', 'whatsapp', 'sms', 'email'] as const;
export type DestinationKind = (typeof DESTINATION_KINDS)[number];

export const KIND_LABELS = Object.fromEntries(CATALOG.map((entry) => [entry.kind, entry.label])) as Record<DestinationKind, string>;

export type DestinationCheck = { ok: true; config: Record<string, string>; hint: string } | { ok: false; error: string };

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

export function checkDestination(kind: string, fields: Record<string, unknown>): DestinationCheck {
  if (kind === 'discord') {
    const webhookUrl = text(fields.webhookUrl);
    if (!/^https:\/\/(discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+$/.test(webhookUrl)) return { ok: false, error: 'Adresse de webhook Discord invalide (https://discord.com/api/webhooks/…).' };
    return { ok: true, config: { webhookUrl }, hint: 'Salon Discord' };
  }
  if (kind === 'telegram') {
    const botToken = text(fields.botToken);
    const chatId = text(fields.chatId);
    if (!/^\d+:[\w-]+$/.test(botToken)) return { ok: false, error: 'Jeton de bot Telegram invalide (format 123456:ABC…).' };
    if (!/^-?\d+$|^@[\w]{4,}$/.test(chatId)) return { ok: false, error: 'Identifiant de discussion Telegram invalide (nombre ou @canal).' };
    return { ok: true, config: { botToken, chatId }, hint: `Discussion ${chatId}` };
  }
  if (kind === 'webhook') {
    const url = text(fields.url);
    const secret = text(fields.secret);
    if (!/^https:\/\//.test(url) && !/^http:\/\/localhost(:\d+)?(\/|$)/.test(url)) return { ok: false, error: 'Adresse invalide : https:// requis.' };
    return { ok: true, config: secret ? { url, secret } : { url }, hint: new URL(url).host };
  }
  if (kind === 'google') {
    const clientId = text(fields.clientId);
    const clientSecret = text(fields.clientSecret);
    const refreshToken = text(fields.refreshToken);
    // Les identifiants peuvent être collés sous forme d'adresse : on garde seulement l'identifiant.
    const idFromUrl = (value: string, marker: string) => value.match(new RegExp(`/${marker}/d/([\\w-]+)`))?.[1] ?? value;
    const calendarId = text(fields.calendarId);
    const spreadsheetId = idFromUrl(text(fields.spreadsheetId), 'spreadsheets');
    const documentId = idFromUrl(text(fields.documentId), 'document');
    if (!clientId || !clientSecret || !refreshToken) return { ok: false, error: 'Renseignez les trois valeurs données par la connexion Google (clientId, clientSecret, refreshToken).' };
    if (!calendarId && !spreadsheetId && !documentId) return { ok: false, error: 'Indiquez au moins un agenda, un tableur ou un document Google.' };
    const sheetName = text(fields.sheetName);
    const config: Record<string, string> = { clientId, clientSecret, refreshToken };
    if (calendarId) config.calendarId = calendarId;
    if (spreadsheetId) config.spreadsheetId = spreadsheetId;
    if (sheetName) config.sheetName = sheetName;
    if (documentId) config.documentId = documentId;
    return { ok: true, config, hint: [calendarId && 'Agenda', spreadsheetId && 'Sheets', documentId && 'Docs'].filter(Boolean).join(' + ') };
  }
  const entry = CATALOG.find((item) => item.kind === kind);
  if (!entry) return { ok: false, error: 'Type de destination inconnu.' };
  const config: Record<string, string> = {};
  for (const field of entry.fields) {
    const value = text(fields[field.name]).replace(field.name === 'to' && kind === 'whatsapp' ? /[\s+]/g : /^$/, '');
    if (!value) { if (field.optional) continue; return { ok: false, error: field.error ?? `${field.label} manquant.` }; }
    if (field.pattern && !field.pattern.test(value)) return { ok: false, error: field.error ?? `${field.label} invalide.` };
    config[field.name] = value;
  }
  return { ok: true, config, hint: entry.hint(config) };
}
