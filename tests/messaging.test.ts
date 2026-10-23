/**
 * Liaisons en un clic : le robot Telegram relie l'espace, guide, range en sujets, enregistre les consignes ;
 * Discord cartographie les salons autorisés et route chaque événement vers le choix du prestataire.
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
import { authorizeUrl, configureGuildRoutes, deleteChannelWebhooks, exchangeDiscordGuilds, inspectGuild, protectDiscordChannelWebhooks, signDiscordState, verifyDiscordState, type DiscordApi } from '../lib/messaging/discord';
import { routeBotDestination } from '../lib/messaging/routing';
import { CHANNELS, channelForEvent } from '../lib/messaging/channels';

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

test('Discord : droits minimaux et état signé', async () => {
  const url = new URL(authorizeUrl({ clientId: '1', redirectUri: 'http://localhost:3000/api/discord/callback', state: 'n' }));
  assert.equal(url.searchParams.get('scope'), 'bot');
  assert.equal(BigInt(url.searchParams.get('permissions')!) & 8n, 0n, 'jamais administrateur');
  assert.notEqual(BigInt(url.searchParams.get('permissions')!) & 536870912n, 0n, 'Gérer les webhooks est demandé');
  assert.equal(BigInt(url.searchParams.get('permissions')!) & 16n, 0n, 'ne crée pas et ne modifie pas les salons');
  assert.equal(BigInt(url.searchParams.get('permissions')!) & 2048n, 0n, 'ne peut pas envoyer comme le bot');
  const state = await signDiscordState({ uid: 1, tid: 2, nonce: 'abc' }, 'secret');
  assert.deepEqual(await verifyDiscordState(state, 'secret'), { uid: 1, tid: 2, nonce: 'abc' });
  assert.equal(await verifyDiscordState(state, 'autre'), null);
  const discover = new URL(authorizeUrl({
    clientId: '1', redirectUri: 'http://localhost:3000/api/discord/callback', state: 'n', scope: 'guilds',
  }));
  assert.equal(discover.searchParams.get('scope'), 'guilds');
  assert.equal(discover.searchParams.has('permissions'), false);
  const install = new URL(authorizeUrl({
    clientId: '1', redirectUri: 'http://localhost:3000/api/discord/callback', state: 'n',
    scope: 'bot', guildId: '12345', disableGuildSelect: true,
  }));
  assert.equal(install.searchParams.get('guild_id'), '12345');
  assert.equal(install.searchParams.get('disable_guild_select'), 'true');
  const installState = await signDiscordState({
    uid: 1, tid: 2, nonce: 'xyz', flow: 'install', destinationId: 3, guildId: '12345',
  }, 'secret');
  assert.deepEqual(await verifyDiscordState(installState, 'secret'), {
    uid: 1, tid: 2, nonce: 'xyz', flow: 'install', destinationId: 3, guildId: '12345',
  });
});

test('Discord : découvre seulement les serveurs administrables sans conserver le jeton utilisateur', async () => {
  const requests: { url: string; authorization: string | undefined }[] = [];
  const fetchMock: typeof fetch = async (input, init) => {
    const url = String(input);
    requests.push({ url, authorization: new Headers(init?.headers).get('authorization') ?? undefined });
    if (url.endsWith('/oauth2/token')) {
      return new Response(JSON.stringify({ access_token: 'temporary-user-token', token_type: 'Bearer' }), { status: 200 });
    }
    return new Response(JSON.stringify([
      { id: '11111', name: 'Sans permission', owner: false, permissions: '0' },
      { id: '22222', name: 'Gestionnaire', owner: false, permissions: '32' },
      { id: '33333', name: 'Propriétaire', owner: true, permissions: '0', icon: 'abc' },
      { id: '44444', name: 'Permission invalide', owner: false, permissions: 'invalide' },
    ]), { status: 200 });
  };
  const candidates = await exchangeDiscordGuilds(
    { code: 'oauth-code', redirectUri: 'http://localhost:3000/api/discord/callback' },
    { DISCORD_CLIENT_ID: 'client', DISCORD_CLIENT_SECRET: 'secret' },
    fetchMock,
  );
  assert.deepEqual(candidates, [
    { id: '22222', name: 'Gestionnaire', icon: null },
    { id: '33333', name: 'Propriétaire', icon: 'abc' },
  ]);
  assert.equal(requests.length, 2);
  assert.equal(requests[1]?.authorization, 'Bearer temporary-user-token');
  assert.equal(JSON.stringify(candidates).includes('temporary-user-token'), false);
});

test('Discord : l’agent cartographie les catégories et les salons texte seulement', async () => {
  const inventory = await inspectGuild(async (_method, path) => {
    assert.equal(path, '/guilds/42/channels');
    return [
      { id: '11111', type: 4, name: 'Demandes' },
      { id: '22222', type: 0, name: 'clients', parent_id: '11111' },
      { id: '33333', type: 5, name: 'annonces', parent_id: '11111' },
      { id: '44444', type: 2, name: 'vocal', parent_id: '11111' },
    ];
  }, '42');
  assert.deepEqual(inventory, [
    { id: '33333', name: 'annonces', parentId: '11111', parentName: 'Demandes' },
    { id: '22222', name: 'clients', parentId: '11111', parentName: 'Demandes' },
  ]);
});

test('Discord : crée un webhook par salon choisi et valide l’appartenance au serveur', async () => {
  const calls: { method: string; path: string; body?: any }[] = [];
  const hooks = new Map<string, { id: string; name: string; token: string }[]>();
  const inventory = [
    { id: '11111', type: 4, name: 'Demandes' },
    { id: '22222', type: 0, name: 'clients', parent_id: '11111' },
    { id: '33333', type: 4, name: 'Suivi' },
    { id: '44444', type: 0, name: 'equipe', parent_id: '33333' },
  ];
  let next = 100000;
  const api: DiscordApi = async (method, path, body: any) => {
    calls.push({ method, path });
    if (method === 'GET' && path === '/guilds/42/channels') return inventory;
    if (method === 'GET' && path.endsWith('/webhooks')) return hooks.get(path.split('/')[2]!) ?? [];
    if (method === 'POST' && path.endsWith('/webhooks')) {
      const hook = { id: String(++next), token: `token-long-${next}`, name: body.name };
      const channelId = path.split('/')[2]!;
      hooks.set(channelId, [...(hooks.get(channelId) ?? []), hook]);
      return hook;
    }
    if (method === 'DELETE') {
      const id = path.split('/')[2]!;
      for (const [channelId, values] of hooks) hooks.set(channelId, values.filter((hook) => hook.id !== id));
      return null;
    }
    throw new Error(`${method} ${path}`);
  };
  const configured = await configureGuildRoutes(api, '42', {
    'lead.created': '22222',
    'draft.ready': '22222',
    'report.ready': '44444',
  });
  assert.equal(configured.inventory.length, 2);
  assert.equal(Object.keys(configured.webhooks).length, 2);
  assert.equal(calls.filter((call) => call.method === 'POST' && call.path.endsWith('/webhooks')).length, 2);
  assert.notEqual(configured.webhooks['22222'], configured.webhooks['44444']);
  const repeated = await configureGuildRoutes(api, '42', configured.routes, configured.webhooks);
  assert.deepEqual(repeated.webhooks, configured.webhooks, 'réutilise les webhooks connus');
  const recovered = await configureGuildRoutes(api, '42', configured.routes);
  assert.deepEqual(recovered.webhooks, configured.webhooks, 'reprend un webhook après interruption avant sauvegarde');
  assert.equal(calls.filter((call) => call.method === 'POST' && call.path.endsWith('/webhooks')).length, 2);
  await assert.rejects(
    configureGuildRoutes(api, '42', { 'lead.created': '99999' }),
    /n’appartient plus à ce serveur/,
  );
  await deleteChannelWebhooks(api, configured.webhooks);
  assert.equal([...hooks.values()].flat().length, 0);
});

test('Discord : nettoie les webhooks créés si la configuration échoue en cours de route', async () => {
  const deleted: string[] = [];
  let next = 100000;
  const api: DiscordApi = async (method, path) => {
    if (method === 'GET' && path === '/guilds/42/channels') return [
      { id: '22222', type: 0, name: 'clients' },
      { id: '44444', type: 0, name: 'equipe' },
    ];
    if (method === 'GET' && path === '/channels/22222/webhooks') return [];
    if (method === 'GET' && path === '/channels/44444/webhooks') throw new Error('Discord indisponible');
    if (method === 'POST' && path === '/channels/22222/webhooks') {
      next += 1;
      return { id: String(next), token: `token-long-${next}`, name: 'Aumatly' };
    }
    if (method === 'DELETE') {
      deleted.push(path.split('/')[2]!);
      return null;
    }
    throw new Error(`${method} ${path}`);
  };

  await assert.rejects(
    configureGuildRoutes(api, '42', { 'lead.created': '22222', 'report.ready': '44444' }),
    /Discord indisponible/,
  );
  assert.deepEqual(deleted, ['100001']);
});

test('Discord : le routage par événement utilise le webhook du salon sélectionné', () => {
  const secret = 'b'.repeat(64);
  const configured = {
    mode: 'bot',
    eventRoutes: JSON.stringify({ 'lead.created': '22222', 'draft.ready': '22222', 'report.ready': '44444' }),
    channelWebhooksEnc: protectDiscordChannelWebhooks({
      '22222': 'https://discord.com/api/webhooks/12345/token-long-clients',
      '44444': 'https://discord.com/api/webhooks/23456/token-long-team',
    }, secret),
  };
  const env = { AUTH_SECRET: secret };
  assert.deepEqual(routeBotDestination('discord', configured, 'lead.created', env), { config: { webhookUrl: 'https://discord.com/api/webhooks/12345/token-long-clients' } });
  assert.deepEqual(routeBotDestination('discord', configured, 'draft.ready', env), { config: { webhookUrl: 'https://discord.com/api/webhooks/12345/token-long-clients' } });
  assert.deepEqual(routeBotDestination('discord', configured, 'report.ready', env), { config: { webhookUrl: 'https://discord.com/api/webhooks/23456/token-long-team' } });
  assert.equal(routeBotDestination('discord', configured, 'followup.due', { AUTH_SECRET: 'wrong' }), null);
});

test('routage : chaque événement a son salon ; les autres connexions ne changent pas', () => {
  assert.equal(channelForEvent('lead.created')!.key, 'demandes');
  assert.equal(channelForEvent('report.ready')!.key, 'rapports');
  assert.equal(routeBotDestination('discord', { webhookUrl: 'https://discord.com/api/webhooks/1/x' }, 'lead.created', {}), undefined);
  assert.equal(routeBotDestination('telegram', { mode: 'bot', chatId: '1' }, 'lead.created', {}), null, 'robot non configuré : rien n’est envoyé');
});
