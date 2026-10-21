/**
 * Telegram en un clic. Un seul robot « Aumatly » pour toute la plateforme (créé une fois par le fondateur) :
 * le prestataire appuie sur « Connecter Telegram », Telegram s'ouvre, il appuie sur « Démarrer » et c'est fini.
 * Le robot prend ensuite la main : il se présente, propose les messages à recevoir, range tout en sujets
 * dans un groupe si le prestataire le souhaite, et enregistre les consignes qu'on lui écrit.
 *
 * Aucun jeton de robot n'est stocké par prestataire : il vient de l'environnement du serveur.
 */
import { createHash, randomBytes } from 'node:crypto';
import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { aiInstructions, connectionLinks, destinations, teams } from '../db/schema';
import { CHANNELS, OUTBOUND, type ChannelKey } from './channels';

type Db = PgDatabase<PgQueryResultHKT, Record<string, unknown>>;
type Env = Record<string, string | undefined>;
export type TelegramApi = (method: string, body?: Record<string, unknown>) => Promise<any>;

const LINK_TTL_MS = 30 * 60 * 1000;
export const MAX_INSTRUCTIONS = 20;

export function telegramConfigured(env: Env = process.env): boolean {
  return /^\d+:[\w-]+$/.test(env.TELEGRAM_BOT_TOKEN ?? '') && /^\w{5,}$/.test(env.TELEGRAM_BOT_USERNAME ?? '');
}

export function telegramApi(token: string, fetchFn: typeof fetch = fetch): TelegramApi {
  return async (method, body = {}) => {
    const response = await fetchFn(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
    });
    const data = (await response.json().catch(() => ({}))) as { ok?: boolean; result?: unknown; description?: string };
    // Le jeton ne figure jamais dans l'erreur.
    if (!data.ok) throw new Error(`Telegram ${method} : ${data.description ?? response.status}`);
    return data.result;
  };
}

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** Prépare les liens « Démarrer » : conversation privée (simple) ou groupe rangé en sujets. */
export async function createTelegramLink(db: Db, teamId: number, env: Env = process.env, now = new Date()) {
  const token = randomBytes(18).toString('base64url'); // 24 caractères, autorisés par Telegram
  const [link] = await db.insert(connectionLinks).values({
    teamId, kind: 'telegram', tokenHash: hashToken(token), expiresAt: new Date(now.getTime() + LINK_TTL_MS),
  }).returning({ id: connectionLinks.id });
  const bot = env.TELEGRAM_BOT_USERNAME;
  return {
    linkId: link!.id,
    privateUrl: `https://t.me/${bot}?start=${token}`,
    // Ajoute le robot à un groupe en administrateur, avec le droit de créer les sujets.
    groupUrl: `https://t.me/${bot}?startgroup=${token}&admin=manage_topics+pin_messages+delete_messages`,
  };
}

/** L'interface attend la liaison : renvoie la destination créée, seulement pour l'espace qui a créé le lien. */
export async function linkStatus(db: Db, teamId: number, linkId: number) {
  const [link] = await db.select().from(connectionLinks)
    .where(and(eq(connectionLinks.id, linkId), eq(connectionLinks.teamId, teamId))).limit(1);
  if (!link) return { status: 'unknown' as const };
  if (link.destinationId) {
    const [destination] = await db.select({ label: destinations.label }).from(destinations).where(eq(destinations.id, link.destinationId)).limit(1);
    return { status: 'linked' as const, label: destination?.label ?? 'Telegram' };
  }
  return link.expiresAt < new Date() ? { status: 'expired' as const } : { status: 'waiting' as const };
}

// ---------------------------------------------------------------------------
// Configuration enregistrée pour une destination Telegram « robot »
// ---------------------------------------------------------------------------

type Config = Record<string, string>;
export const isTelegramBot = (kind: string, config: Config) => kind === 'telegram' && config.mode === 'bot';

export function enabledTypes(config: Config): ChannelKey[] {
  const keys = (config.types ?? OUTBOUND.map((c) => c.key).join(',')).split(',').filter(Boolean);
  return keys.filter((key): key is ChannelKey => CHANNELS.some((c) => c.key === key));
}

export function topicsOf(config: Config): Partial<Record<ChannelKey, number>> {
  try {
    return JSON.parse(config.topics ?? '{}');
  } catch {
    return {};
  }
}

function typesKeyboard(config: Config, withGroupButton: boolean) {
  const on = enabledTypes(config);
  const rows = OUTBOUND.map((channel) => [{ text: `${on.includes(channel.key) ? '✓' : '○'} ${channel.label}`, callback_data: `t:${channel.key}` }]);
  if (withGroupButton) rows.push([{ text: 'Ranger par salons dans un groupe', callback_data: 'groupe' }]);
  return { inline_keyboard: rows };
}

// ---------------------------------------------------------------------------
// Traitement des messages reçus par le robot
// ---------------------------------------------------------------------------

type Chat = { id: number; type: string; title?: string; first_name?: string; username?: string; is_forum?: boolean };
type Message = { message_id: number; chat: Chat; text?: string; message_thread_id?: number; from?: { id: number; first_name?: string } };
type Update = { update_id: number; message?: Message; callback_query?: { id: string; data?: string; message?: Message; from: { id: number } } };

async function destinationsForChat(db: Db, chatId: number) {
  const rows = await db.select().from(destinations).where(eq(destinations.kind, 'telegram'));
  return rows.filter((row) => isTelegramBot(row.kind, row.config) && row.config.chatId === String(chatId));
}

const chatLabel = (chat: Chat) => chat.title ?? [chat.first_name, chat.username && `@${chat.username}`].filter(Boolean).join(' ') ?? 'Telegram';

export async function handleTelegramUpdate(db: Db, update: Update, api: TelegramApi, env: Env = process.env, now = new Date()): Promise<string> {
  if (update.callback_query) return handleCallback(db, update.callback_query, api, env, now);
  const message = update.message;
  if (!message?.text) return 'ignored';
  const text = message.text.trim();

  const start = text.match(/^\/start(?:@\w+)?(?:\s+([\w-]{8,64}))?$/);
  if (start) return start[1] ? pair(db, message, start[1], api, env, now) : welcomeUnlinked(message, api);

  const linked = await destinationsForChat(db, message.chat.id);
  if (!linked.length) {
    if (message.chat.type === 'private') await welcomeUnlinked(message, api);
    return 'unlinked';
  }

  if (/^\/aide(?:@\w+)?$/.test(text) || /^\/help(?:@\w+)?$/.test(text)) {
    await api('sendMessage', { chat_id: message.chat.id, message_thread_id: message.message_thread_id, text: helpText() });
    return 'help';
  }
  if (/^\/consignes(?:@\w+)?$/.test(text)) return listInstructions(db, linked[0]!.teamId, message, api);
  const forget = text.match(/^\/oublier(?:@\w+)?\s+(\d{1,2})$/);
  if (forget) return forgetInstruction(db, linked[0]!.teamId, Number(forget[1]), message, api);
  if (text.startsWith('/')) return 'unknown_command';

  // Une consigne : en privé, ou dans le sujet « Consignes » d'un groupe.
  for (const destination of linked) {
    const inConsignes = message.chat.type === 'private' || topicsOf(destination.config).consignes === message.message_thread_id;
    if (!inConsignes) continue;
    await saveInstruction(db, destination.teamId, text, 'telegram');
    await api('sendMessage', {
      chat_id: message.chat.id, message_thread_id: message.message_thread_id, reply_parameters: { message_id: message.message_id },
      text: 'Consigne enregistrée. L’IA l’appliquera à vos prochaines réponses (les règles de sécurité restent prioritaires).\n/consignes pour les revoir.',
    });
    return 'instruction';
  }
  return 'ignored';
}

async function welcomeUnlinked(message: Message, api: TelegramApi) {
  await api('sendMessage', {
    chat_id: message.chat.id,
    text: 'Bonjour, je suis Aumatly. Pour me relier à votre espace, ouvrez Aumatly → Connexions → Telegram, puis appuyez sur « Ouvrir Telegram ».',
  });
  return 'unlinked';
}

async function pair(db: Db, message: Message, token: string, api: TelegramApi, env: Env, now: Date): Promise<string> {
  const [link] = await db.select().from(connectionLinks)
    .where(and(eq(connectionLinks.tokenHash, hashToken(token)), eq(connectionLinks.kind, 'telegram'), isNull(connectionLinks.usedAt), gt(connectionLinks.expiresAt, now)))
    .limit(1);
  if (!link) {
    await api('sendMessage', { chat_id: message.chat.id, text: 'Ce lien a expiré ou a déjà servi. Revenez dans Aumatly → Connexions → Telegram pour en obtenir un nouveau.' });
    return 'expired';
  }
  const [team] = await db.select({ name: teams.name }).from(teams).where(eq(teams.id, link.teamId)).limit(1);
  const chat = message.chat;
  const isGroup = chat.type === 'group' || chat.type === 'supergroup';

  // Même discussion déjà reliée à cet espace : on la réutilise au lieu d'en créer une seconde.
  const existing = (await destinationsForChat(db, chat.id)).find((row) => row.teamId === link.teamId);
  const config: Config = {
    mode: 'bot', chatId: String(chat.id), chatType: chat.type, chatTitle: chatLabel(chat).slice(0, 80),
    types: existing?.config.types ?? OUTBOUND.map((c) => c.key).join(','), topics: existing?.config.topics ?? '{}',
  };
  if (!existing) {
    const count = (await db.select({ id: destinations.id }).from(destinations).where(eq(destinations.teamId, link.teamId))).length;
    if (count >= 8) {
      await api('sendMessage', { chat_id: chat.id, text: 'Votre espace Aumatly a déjà huit connexions : supprimez-en une dans Aumatly → Connexions, puis réessayez.' });
      return 'limit';
    }
  }
  const label = isGroup ? `Telegram — groupe ${config.chatTitle}` : `Telegram — ${config.chatTitle}`;
  const destinationId = existing
    ? (await db.update(destinations).set({ config, label, enabled: true }).where(eq(destinations.id, existing.id)).returning({ id: destinations.id }))[0]!.id
    : (await db.insert(destinations).values({ teamId: link.teamId, kind: 'telegram', label: label.slice(0, 100), config }).returning({ id: destinations.id }))[0]!.id;
  await db.update(connectionLinks).set({ usedAt: now, destinationId }).where(eq(connectionLinks.id, link.id));

  const name = team?.name ?? 'votre espace';
  if (!isGroup) {
    await api('sendMessage', {
      chat_id: chat.id,
      text: `Bonjour${message.from?.first_name ? ` ${message.from.first_name}` : ''}, je suis Aumatly, l’assistant de ${name}.\nVotre Telegram est relié : vous n’avez rien d’autre à faire.`,
    });
    await api('sendMessage', {
      chat_id: chat.id,
      text: 'Voici ce que je vous enverrai ici. Appuyez sur une ligne pour l’activer ou la couper :',
      reply_markup: typesKeyboard(config, true),
    });
    await api('sendMessage', { chat_id: chat.id, text: 'Pour donner une consigne à l’IA, écrivez-la simplement ici, une par message.\n\n' + helpText() });
    return 'paired_private';
  }
  await setupGroup(db, destinationId, chat, config, api, name);
  return 'paired_group';
}

/** Dans un groupe : un sujet par type de message, avec un mot d'accueil dans chacun. */
async function setupGroup(db: Db, destinationId: number, chat: Chat, config: Config, api: TelegramApi, teamName: string) {
  const info = await api('getChat', { chat_id: chat.id }).catch(() => chat) as Chat;
  if (!info.is_forum) {
    await api('sendMessage', {
      chat_id: chat.id,
      text: `Bonjour, je suis Aumatly, l’assistant de ${teamName}. Ce groupe est relié.\n\nPour que je range vos messages par salons (Demandes, Réponses prêtes, Relances…), activez les sujets : touchez le nom du groupe → Modifier → Sujets. Puis appuyez sur le bouton ci-dessous.`,
      reply_markup: { inline_keyboard: [[{ text: 'C’est fait, créer les salons', callback_data: 'sujets' }]] },
    });
    return 'needs_topics';
  }
  const topics = topicsOf(config);
  for (const channel of CHANNELS) {
    if (topics[channel.key]) continue;
    try {
      const topic = await api('createForumTopic', { chat_id: chat.id, name: channel.label });
      topics[channel.key] = topic.message_thread_id;
      await api('sendMessage', { chat_id: chat.id, message_thread_id: topic.message_thread_id, text: channel.welcome });
    } catch {
      await api('sendMessage', {
        chat_id: chat.id,
        text: 'Je n’ai pas le droit de créer les sujets. Rendez-moi administrateur avec « Gérer les sujets », puis appuyez sur le bouton.',
        reply_markup: { inline_keyboard: [[{ text: 'C’est fait, créer les salons', callback_data: 'sujets' }]] },
      });
      break;
    }
  }
  await db.update(destinations).set({ config: { ...config, topics: JSON.stringify(topics) } }).where(eq(destinations.id, destinationId));
  if (Object.keys(topics).length === CHANNELS.length) {
    await api('sendMessage', { chat_id: chat.id, text: `C’est prêt : chaque type de message a son salon. Écrivez vos consignes pour l’IA dans « Consignes ».` });
    return 'topics_ready';
  }
  return 'topics_partial';
}

async function handleCallback(db: Db, query: NonNullable<Update['callback_query']>, api: TelegramApi, env: Env, now: Date) {
  const chat = query.message?.chat;
  const linked = chat ? await destinationsForChat(db, chat.id) : [];
  if (!chat || !linked.length) {
    await api('answerCallbackQuery', { callback_query_id: query.id, text: 'Cette discussion n’est plus reliée à Aumatly.' });
    return 'unlinked';
  }
  const destination = linked[0]!;
  const data = query.data ?? '';

  if (data.startsWith('t:')) {
    const key = data.slice(2) as ChannelKey;
    const on = new Set(enabledTypes(destination.config));
    if (on.has(key)) on.delete(key); else on.add(key);
    const config = { ...destination.config, types: OUTBOUND.map((c) => c.key).filter((k) => on.has(k)).join(',') };
    await db.update(destinations).set({ config }).where(eq(destinations.id, destination.id));
    await api('editMessageReplyMarkup', { chat_id: chat.id, message_id: query.message!.message_id, reply_markup: typesKeyboard(config, chat.type === 'private') });
    const label = OUTBOUND.find((c) => c.key === key)?.label ?? key;
    await api('answerCallbackQuery', { callback_query_id: query.id, text: on.has(key) ? `${label} : activé` : `${label} : coupé` });
    return 'toggled';
  }
  if (data === 'groupe') {
    const link = await createTelegramLink(db, destination.teamId, env, now);
    await api('answerCallbackQuery', { callback_query_id: query.id });
    await api('sendMessage', {
      chat_id: chat.id,
      text: 'Choisissez (ou créez) un groupe : je m’y installe et je crée un salon par type de message.',
      reply_markup: { inline_keyboard: [[{ text: 'Choisir un groupe', url: link.groupUrl }]] },
    });
    return 'group_link';
  }
  if (data === 'sujets') {
    await api('answerCallbackQuery', { callback_query_id: query.id, text: 'Je crée les salons…' });
    const [team] = await db.select({ name: teams.name }).from(teams).where(eq(teams.id, destination.teamId)).limit(1);
    return setupGroup(db, destination.id, chat, destination.config, api, team?.name ?? 'votre espace');
  }
  await api('answerCallbackQuery', { callback_query_id: query.id });
  return 'ignored';
}

function helpText() {
  return 'Commandes :\n/consignes — voir vos consignes pour l’IA\n/oublier 2 — retirer la consigne n° 2\n/aide — cette aide';
}

// ---------------------------------------------------------------------------
// Consignes pour l'IA
// ---------------------------------------------------------------------------

export async function saveInstruction(db: Db, teamId: number, text: string, source: string) {
  const clean = text.replace(/\s+/g, ' ').trim().slice(0, 500);
  if (!clean) return;
  await db.insert(aiInstructions).values({ teamId, text: clean, source });
  // Au-delà de 20 consignes actives, les plus anciennes sont mises de côté (jamais supprimées).
  const active = await db.select({ id: aiInstructions.id }).from(aiInstructions)
    .where(and(eq(aiInstructions.teamId, teamId), eq(aiInstructions.active, true))).orderBy(desc(aiInstructions.createdAt), desc(aiInstructions.id));
  for (const old of active.slice(MAX_INSTRUCTIONS)) await db.update(aiInstructions).set({ active: false }).where(eq(aiInstructions.id, old.id));
}

export async function activeInstructions(db: Db, teamId: number) {
  return db.select().from(aiInstructions)
    .where(and(eq(aiInstructions.teamId, teamId), eq(aiInstructions.active, true))).orderBy(aiInstructions.createdAt, aiInstructions.id);
}

async function listInstructions(db: Db, teamId: number, message: Message, api: TelegramApi) {
  const rows = await activeInstructions(db, teamId);
  const text = rows.length
    ? `Vos consignes pour l’IA :\n${rows.map((row, index) => `${index + 1}. ${row.text}`).join('\n')}\n\n/oublier 2 pour retirer la n° 2.`
    : 'Aucune consigne pour l’instant. Écrivez-en une, par exemple : « Toujours proposer un appel visio ».';
  await api('sendMessage', { chat_id: message.chat.id, message_thread_id: message.message_thread_id, text });
  return 'list';
}

async function forgetInstruction(db: Db, teamId: number, index: number, message: Message, api: TelegramApi) {
  const rows = await activeInstructions(db, teamId);
  const row = rows[index - 1];
  if (row) await db.update(aiInstructions).set({ active: false }).where(eq(aiInstructions.id, row.id));
  await api('sendMessage', {
    chat_id: message.chat.id, message_thread_id: message.message_thread_id,
    text: row ? `Consigne retirée : « ${row.text} ».` : `Il n’y a pas de consigne n° ${index}. /consignes pour la liste.`,
  });
  return row ? 'forgotten' : 'not_found';
}
