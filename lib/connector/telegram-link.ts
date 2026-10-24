import 'server-only';

// Telegram en un clic : « Connecter Telegram » ouvre le bot Aumatly avec un code à usage unique
// (t.me/<bot>?start=<code>) ; dès que le prestataire touche « Démarrer », la discussion est reliée.
// Fonctionne sans adresse publique (lecture des messages du bot à la demande, getUpdates).

import { randomBytes } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { destinations } from '@/lib/db/schema';
import { siteConfig } from '@/lib/config';

const API = (token: string, method: string) => `https://api.telegram.org/bot${token}/${method}`;
const VALIDITY_MS = 15 * 60 * 1000;

type Update = { update_id: number; message?: { text?: string; chat?: { id: number; first_name?: string; title?: string; username?: string } } };

export async function createTelegramLink(teamId: number): Promise<{ id: number; url: string } | null> {
  const username = process.env.TELEGRAM_BOT_USERNAME?.replace(/^@/, '');
  if (!username || !process.env.TELEGRAM_BOT_TOKEN) return null;
  const code = randomBytes(18).toString('base64url'); // 24 caractères [A-Za-z0-9_-], accepté par Telegram
  const [row] = await db.insert(destinations).values({
    teamId, kind: 'telegram', label: 'Telegram (en attente)', enabled: false,
    config: { mode: 'bot', pendingCode: code, pendingUntil: new Date(Date.now() + VALIDITY_MS).toISOString() },
  }).returning();
  return { id: row.id, url: `https://t.me/${username}?start=${code}` };
}

async function telegram<T>(method: string, body: Record<string, unknown>): Promise<T | null> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return null;
  try {
    const response = await fetch(API(token, method), {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10000),
    });
    const data = (await response.json()) as { ok?: boolean; result?: T };
    return data.ok ? (data.result ?? null) : null;
  } catch {
    return null;
  }
}

/** Lit les « /start <code> » reçus par le bot et relie les discussions correspondantes. */
export async function processTelegramStarts(): Promise<number> {
  const updates = await telegram<Update[]>('getUpdates', { timeout: 0, allowed_updates: ['message'] });
  if (!updates?.length) return 0;
  let linked = 0;
  for (const update of updates) {
    const code = update.message?.text?.match(/^\/start\s+([\w-]{8,64})$/)?.[1];
    const chat = update.message?.chat;
    if (!code || !chat) continue;
    const [pending] = await db.select().from(destinations)
      .where(and(eq(destinations.kind, 'telegram'), eq(destinations.enabled, false), sql`${destinations.config}->>'pendingCode' = ${code}`)).limit(1);
    if (!pending || Date.parse(pending.config.pendingUntil ?? '') < Date.now()) continue;
    const who = chat.title || chat.first_name || chat.username || 'Telegram';
    await db.update(destinations).set({ enabled: true, label: `Telegram — ${who}`.slice(0, 100), config: { mode: 'bot', chatId: String(chat.id), name: who } }).where(eq(destinations.id, pending.id));
    await telegram('sendMessage', { chat_id: chat.id, text: `✅ ${siteConfig.name} est relié.\nVous recevrez ici vos nouvelles demandes, les messages des couples et les relances à faire.` });
    linked++;
  }
  // Accusé de réception : ces messages ne seront plus renvoyés par Telegram.
  await telegram('getUpdates', { offset: Math.max(...updates.map((update) => update.update_id)) + 1, timeout: 0 });
  return linked;
}

/** État d'une liaison en cours (l'interface interroge toutes les 2 secondes). */
export async function telegramLinkStatus(teamId: number, id: number): Promise<'relie' | 'attente' | 'expire'> {
  const read = async () => (await db.select().from(destinations).where(and(eq(destinations.id, id), eq(destinations.teamId, teamId))).limit(1))[0];
  let row = await read();
  if (!row) return 'expire';
  if (row.enabled && row.config.chatId) return 'relie';
  await processTelegramStarts();
  row = await read();
  if (row?.enabled && row.config.chatId) return 'relie';
  if (!row || Date.parse(row.config.pendingUntil ?? '') < Date.now()) {
    if (row) await db.delete(destinations).where(eq(destinations.id, row.id));
    return 'expire';
  }
  return 'attente';
}
