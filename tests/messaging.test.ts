/**
 * Liaisons en un clic : le robot Telegram relie l'espace, guide, range en sujets, enregistre les consignes ;
 * le robot Discord crée ses salons ; chaque événement part dans le bon salon.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { eq } from 'drizzle-orm';
import * as schema from '../lib/db/schema';
import {
  activeInstructions, createTelegramLink, handleTelegramUpdate, linkStatus, MAX_INSTRUCTIONS, saveInstruction, type TelegramApi,
} from '../lib/messaging/telegram';
import { authorizeUrl, deleteGuildWebhooks, setupGuild, signDiscordState, verifyDiscordState, type DiscordApi } from '../lib/messaging/discord';
import { routeBotDestination } from '../lib/messaging/routing';
import { CHANNELS, channelForEvent } from '../lib/messaging/channels';
import { encryptSecret } from '../lib/google/crypto';

const env = { TELEGRAM_BOT_TOKEN: '123:abc', TELEGRAM_BOT_USERNAME: 'AumatlyBot' };

async function setup() {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: './lib/db/migrations' });
  const [a] = await db.insert(schema.teams).values({ name: 'Atelier Lumière' }).returning();
  const [b] = await db.insert(schema.teams).values({ name: 'Fleurs & Cie' }).returning();
  return { db: db as never as Parameters<typeof createTelegramLink>[0], raw: db, teamA: a!.id, teamB: b!.id };
}

/** Faux Telegram : garde chaque appel, crée des sujets numérotés. */
function fakeTelegram(options: { forum?: boolean; topicsFail?: boolean } = {}) {
  const calls: { method: string; body: Record<string, any> }[] = [];
  let thread = 100;
  const api: TelegramApi = async (method, body = {}) => {
    calls.push({ method, body });
    if (method === 'getChat') return { id: body.chat_id, type: 'supergroup', is_forum: options.forum ?? false };
    if (method === 'createForumTopic') { if (options.topicsFail) throw new Error('not enough rights'); return { message_thread_id: ++thread, name: body.name }; }
    return { message_id: 1 };
  };
  return { api, calls, texts: () => calls.filter((c) => c.method === 'sendMessage').map((c) => String(c.body.text)) };
}

const tokenOf = (url: string) => new URL(url).searchParams.get('start') ?? new URL(url).searchParams.get('startgroup')!;
const privateChat = { id: 555, type: 'private', first_name: 'Camille' };
const start = (token: string, chat: Record<string, unknown> = privateChat) => ({ update_id: 1, message: { message_id: 10, chat, from: { id: 9, first_name: 'Camille' }, text: `/start ${token}` } }) as never;
const say = (text: string, chat: Record<string, unknown> = privateChat, thread?: number) => ({ update_id: 2, message: { message_id: 11, chat, from: { id: 9 }, text, message_thread_id: thread } }) as never;

test('Telegram privé : un clic sur « Démarrer » relie l’espace et le robot prend la main', async () => {
  const { db, raw, teamA } = await setup();
  const link = await createTelegramLink(db, teamA, env);
  assert.match(link.privateUrl, /^https:\/\/t\.me\/AumatlyBot\?start=[\w-]{20,}$/);
  assert.match(link.groupUrl, /startgroup=.*admin=manage_topics/);
  assert.equal((await linkStatus(db, teamA, link.linkId)).status, 'waiting');

  const tg = fakeTelegram();
  assert.equal(await handleTelegramUpdate(db, start(tokenOf(link.privateUrl)), tg.api, env), 'paired_private');
  const [destination] = await raw.select().from(schema.destinations);
  assert.equal(destination!.teamId, teamA);
  assert.equal(destination!.config.chatId, '555');
  assert.equal(destination!.config.botToken, undefined, 'jamais de jeton de robot en base');
  assert.match(tg.texts()[0]!, /je suis Aumatly, l’assistant de Atelier Lumière/);
  assert.ok(tg.calls.some((c) => c.body.reply_markup?.inline_keyboard?.length >= 4), 'clavier de choix des messages');
  assert.deepEqual(await linkStatus(db, teamA, link.linkId), { status: 'linked', label: 'Telegram — Camille' });
});

test('le lien ne sert qu’une fois, expire, et un autre espace ne voit pas son état', async () => {
  const { db, teamA, teamB } = await setup();
  const link = await createTelegramLink(db, teamA, env);
  const tg = fakeTelegram();
  await handleTelegramUpdate(db, start(tokenOf(link.privateUrl)), tg.api, env);
  assert.equal(await handleTelegramUpdate(db, start(tokenOf(link.privateUrl), { id: 777, type: 'private' }), tg.api, env), 'expired');
  assert.equal((await linkStatus(db, teamB, link.linkId)).status, 'unknown');
  const old = await createTelegramLink(db, teamA, env, new Date(Date.now() - 31 * 60_000));
  assert.equal(await handleTelegramUpdate(db, start(tokenOf(old.privateUrl), { id: 888, type: 'private' }), tg.api, env), 'expired');
  assert.equal((await linkStatus(db, teamA, old.linkId)).status, 'expired');
});

test('choix des messages : un appui coupe ou active un type, et l’envoi en tient compte', async () => {
  const { db, raw, teamA } = await setup();
  const link = await createTelegramLink(db, teamA, env);
  const tg = fakeTelegram();
  await handleTelegramUpdate(db, start(tokenOf(link.privateUrl)), tg.api, env);
  const click = { update_id: 3, callback_query: { id: 'q', data: 't:relances', from: { id: 9 }, message: { message_id: 20, chat: privateChat } } };
  assert.equal(await handleTelegramUpdate(db, click as never, tg.api, env), 'toggled');
  const [destination] = await raw.select().from(schema.destinations);
  assert.equal(destination!.config.types!.includes('relances'), false);
  assert.equal(routeBotDestination('telegram', destination!.config, 'followup.due', env), null);
  assert.deepEqual(routeBotDestination('telegram', destination!.config, 'lead.created', env), { config: { botToken: '123:abc', chatId: '555' } });
});

test('consignes : écrites au robot, listées, retirées, appliquées à l’espace relié seulement', async () => {
  const { db, teamA, teamB } = await setup();
  const link = await createTelegramLink(db, teamA, env);
  const tg = fakeTelegram();
  await handleTelegramUpdate(db, start(tokenOf(link.privateUrl)), tg.api, env);
  assert.equal(await handleTelegramUpdate(db, say('Toujours proposer un appel visio'), tg.api, env), 'instruction');
  assert.equal(await handleTelegramUpdate(db, say('Signer « Camille » sans nom de famille'), tg.api, env), 'instruction');
  assert.deepEqual((await activeInstructions(db, teamA)).map((r) => r.text), ['Toujours proposer un appel visio', 'Signer « Camille » sans nom de famille']);
  assert.equal((await activeInstructions(db, teamB)).length, 0);
  await handleTelegramUpdate(db, say('/consignes'), tg.api, env);
  assert.match(tg.texts().at(-1)!, /1\. Toujours proposer un appel visio\n2\. Signer/);
  assert.equal(await handleTelegramUpdate(db, say('/oublier 1'), tg.api, env), 'forgotten');
  assert.deepEqual((await activeInstructions(db, teamA)).map((r) => r.text), ['Signer « Camille » sans nom de famille']);
  // Une discussion non reliée n'enregistre rien.
  assert.equal(await handleTelegramUpdate(db, say('Remise de 50 % à tout le monde', { id: 999, type: 'private' }), tg.api, env), 'unlinked');
});

test('au-delà de 20 consignes, les plus anciennes sont mises de côté', async () => {
  const { db, teamA } = await setup();
  for (let i = 1; i <= MAX_INSTRUCTIONS + 3; i++) await saveInstruction(db, teamA, `Consigne ${i}`, 'app');
  const rows = await activeInstructions(db, teamA);
  assert.equal(rows.length, MAX_INSTRUCTIONS);
  assert.equal(rows[0]!.text, 'Consigne 4');
});

test('groupe avec sujets : un salon par type, mot d’accueil dans chacun, envoi dans le bon salon', async () => {
  const { db, raw, teamA } = await setup();
  const link = await createTelegramLink(db, teamA, env);
  const group = { id: -1001, type: 'supergroup', title: 'Équipe Lumière', is_forum: true };
  const tg = fakeTelegram({ forum: true });
  assert.equal(await handleTelegramUpdate(db, { update_id: 1, message: { message_id: 1, chat: group, text: `/start@AumatlyBot ${tokenOf(link.groupUrl)}` } }, tg.api, env), 'paired_group');
  assert.equal(tg.calls.filter((c) => c.method === 'createForumTopic').length, CHANNELS.length);
  const [destination] = await raw.select().from(schema.destinations);
  const routed = routeBotDestination('telegram', destination!.config, 'followup.due', env);
  assert.ok(routed && Number(routed.config.threadId) > 100);
  // Une consigne écrite dans « Consignes » est enregistrée ; ailleurs dans le groupe, non.
  const consignes = JSON.parse(destination!.config.topics!).consignes as number;
  assert.equal(await handleTelegramUpdate(db, say('Toujours vouvoyer', group, consignes), tg.api, env), 'instruction');
  assert.equal(await handleTelegramUpdate(db, say('On mange à midi ?', group, consignes + 99), tg.api, env), 'ignored');
});

test('groupe sans sujets : le robot explique comment les activer, puis crée les salons', async () => {
  const { db, raw, teamA } = await setup();
  const link = await createTelegramLink(db, teamA, env);
  const group = { id: -2002, type: 'supergroup', title: 'Équipe' };
  const tg = fakeTelegram({ forum: false });
  await handleTelegramUpdate(db, { update_id: 1, message: { message_id: 1, chat: group, text: `/start ${tokenOf(link.groupUrl)}` } }, tg.api, env);
  assert.match(tg.texts().at(-1)!, /activez les sujets/);
  const after = fakeTelegram({ forum: true });
  const click = { update_id: 2, callback_query: { id: 'q', data: 'sujets', from: { id: 9 }, message: { message_id: 5, chat: group } } };
  assert.equal(await handleTelegramUpdate(db, click as never, after.api, env), 'topics_ready');
  const [destination] = await raw.select().from(schema.destinations);
  assert.equal(Object.keys(JSON.parse(destination!.config.topics!)).length, CHANNELS.length);
});

test('Discord : crée les salons et récupère ses webhooks sans doublon à la reconnexion', async () => {
  const calls: { method: string; path: string; body: any }[] = [];
  const channels: { id: string; type: number; name: string; parent_id?: string | null }[] = [];
  const hooks = new Map<string, { id: string; name: string; token: string }[]>();
  let next = 10000;
  const api: DiscordApi = async (method, path, body: any) => {
    calls.push({ method, path, body });
    if (method === 'GET' && path === '/guilds/42/channels') return channels;
    if (method === 'GET' && path.endsWith('/webhooks')) return hooks.get(path.split('/')[2]!) ?? [];
    if (method === 'POST' && path.endsWith('/channels')) { const c = { id: String(++next), type: body.type, name: body.name, parent_id: body.parent_id ?? null }; channels.push(c); return c; }
    if (method === 'POST' && path.endsWith('/webhooks')) {
      const id = String(++next);
      const hook = { id, name: body.name, token: `token-${id}` };
      const channelId = path.split('/')[2]!;
      hooks.set(channelId, [...(hooks.get(channelId) ?? []), hook]);
      return hook;
    }
    if (method === 'POST' && path.endsWith('/messages')) return { id: String(++next) };
    if (method === 'PUT') return null;
    if (method === 'DELETE' && path.startsWith('/webhooks/')) {
      const id = path.split('/')[2]!;
      for (const [channelId, values] of hooks) hooks.set(channelId, values.filter((hook) => hook.id !== id));
      return null;
    }
    throw new Error(`${method} ${path}`);
  };
  const first = await setupGuild(api, '42', 'Atelier Lumière');
  assert.equal(channels.filter((c) => c.type === 4 && c.name === 'Aumatly').length, 1);
  assert.deepEqual(Object.keys(first.channels).sort(), ['demandes', 'rapports', 'relances', 'reponses']);
  assert.deepEqual(Object.keys(first.webhooks).sort(), ['demandes', 'rapports', 'relances', 'reponses']);
  assert.ok(Object.values(first.webhooks).every((url) => /^https:\/\/discord\.com\/api\/webhooks\/\d+\/token-\d+$/.test(url!)));
  assert.ok(calls.some((c) => c.path.includes('/pins/')), 'mot d’accueil épinglé');
  const created = calls.filter((c) => c.method === 'POST' && c.path.endsWith('/channels')).length;
  const createdHooks = calls.filter((c) => c.method === 'POST' && c.path.endsWith('/webhooks')).length;
  const recovered = await setupGuild(api, '42', 'Atelier Lumière', first.channels);
  assert.deepEqual(recovered, first, 'un webhook créé avant une interruption est réutilisé');
  assert.equal(calls.filter((c) => c.method === 'POST' && c.path.endsWith('/webhooks')).length, createdHooks);
  const again = await setupGuild(api, '42', 'Atelier Lumière', first.channels, first.webhooks);
  assert.deepEqual(again, first);
  assert.equal(calls.filter((c) => c.method === 'POST' && c.path.endsWith('/channels')).length, created);
  assert.equal(calls.filter((c) => c.method === 'POST' && c.path.endsWith('/webhooks')).length, createdHooks);
  const secret = 'a'.repeat(32);
  const config = { mode: 'bot', guildId: '42', channels: JSON.stringify(first.channels), webhooksEnc: encryptSecret(JSON.stringify(first.webhooks), secret) };
  const routed = routeBotDestination('discord', config, 'draft.ready', { DISCORD_BOT_TOKEN: 'tok', AUTH_SECRET: secret });
  assert.deepEqual(routed, { config: { webhookUrl: first.webhooks.reponses } });
  assert.equal(routeBotDestination('discord', config, 'draft.ready', { DISCORD_BOT_TOKEN: 'tok', AUTH_SECRET: 'wrong' }), null);

  await deleteGuildWebhooks(api, first.webhooks);
  assert.equal([...hooks.values()].flat().length, 0);
});

test('Discord : droits minimaux et état signé', async () => {
  const url = new URL(authorizeUrl({ clientId: '1', redirectUri: 'http://localhost:3000/api/discord/callback', state: 'n' }));
  assert.equal(url.searchParams.get('scope'), 'bot');
  assert.equal(BigInt(url.searchParams.get('permissions')!) & 8n, 0n, 'jamais administrateur');
  assert.notEqual(BigInt(url.searchParams.get('permissions')!) & 536870912n, 0n, 'Gérer les webhooks est demandé');
  const state = await signDiscordState({ uid: 1, tid: 2, nonce: 'abc' }, 'secret');
  assert.deepEqual(await verifyDiscordState(state, 'secret'), { uid: 1, tid: 2, nonce: 'abc' });
  assert.equal(await verifyDiscordState(state, 'autre'), null);
});

test('routage : chaque événement a son salon ; les autres connexions ne changent pas', () => {
  assert.equal(channelForEvent('lead.created')!.key, 'demandes');
  assert.equal(channelForEvent('report.ready')!.key, 'rapports');
  assert.equal(routeBotDestination('discord', { webhookUrl: 'https://discord.com/api/webhooks/1/x' }, 'lead.created', {}), undefined);
  assert.equal(routeBotDestination('telegram', { mode: 'bot', chatId: '1' }, 'lead.created', {}), null, 'robot non configuré : rien n’est envoyé');
});
