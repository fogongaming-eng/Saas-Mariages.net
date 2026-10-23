/** Autorisation Discord, cartographie des salons et webhooks de notification. */
import { SignJWT, jwtVerify } from 'jose';
import { CHANNELS, type Channel, type ChannelKey } from './channels';
import { decryptSecret, encryptSecret } from '@/lib/google/crypto';

type Env = Record<string, string | undefined>;
type Config = Record<string, string>;
export type DiscordApi = (method: 'GET' | 'POST' | 'DELETE' | 'PUT', path: string, body?: unknown) => Promise<any>;

const API = 'https://discord.com/api/v10';
// Voir les salons (1024) et gérer les webhooks (536870912) ; aucun droit d'administration ou de modération.
export const BOT_PERMISSIONS = String(1024 + 536870912);
export const DISCORD_STATE_COOKIE = 'discord_oauth';

export function discordConfigured(env: Env = process.env): boolean {
  return Boolean(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET && env.DISCORD_BOT_TOKEN);
}

export const isDiscordBot = (kind: string, config: Config) => kind === 'discord' && config.mode === 'bot';

export type DiscordWebhookKey = Exclude<ChannelKey, 'consignes'>;
export type DiscordWebhooks = Partial<Record<DiscordWebhookKey, string>>;
const DISCORD_CHANNELS = CHANNELS.filter((channel): channel is Channel & { key: DiscordWebhookKey } => channel.key !== 'consignes');

const WEBHOOK_URL = /^https:\/\/discord\.com\/api\/webhooks\/(\d{5,25})\/([\w-]{8,})$/;
export const DISCORD_WEBHOOK_PURPOSE = 'discord-webhooks-v1';

export const DISCORD_EVENT_OPTIONS = [
  { key: 'lead.created', label: 'Nouvelles demandes' },
  { key: 'draft.ready', label: 'Réponses prêtes' },
  { key: 'reply.sent', label: 'Réponses envoyées' },
  { key: 'followup.due', label: 'Relances à effectuer' },
  { key: 'report.ready', label: 'Rapports' },
] as const;
export type DiscordEventType = (typeof DISCORD_EVENT_OPTIONS)[number]['key'];

export type DiscordGuildChannel = { id: string; name: string; parentId: string | null; parentName: string | null };
export type DiscordEventRoutes = Partial<Record<DiscordEventType, string>>;
export type DiscordChannelWebhooks = Record<string, string>;
export type DiscordGuildCandidate = { id: string; name: string; icon: string | null };

export function isDiscordEventType(value: string): value is DiscordEventType {
  return DISCORD_EVENT_OPTIONS.some((item) => item.key === value);
}

export function discordRedirectUri(baseUrl: string) {
  return `${baseUrl.replace(/\/$/, '')}/api/discord/callback`;
}

export function authorizeUrl(p: {
  clientId: string;
  redirectUri: string;
  state: string;
  scope?: string;
  guildId?: string;
  disableGuildSelect?: boolean;
}) {
  const url = new URL('https://discord.com/oauth2/authorize');
  const params = new URLSearchParams({
    client_id: p.clientId, scope: p.scope ?? 'bot', response_type: 'code',
    redirect_uri: p.redirectUri, state: p.state, integration_type: '0',
  }).toString();
  url.search = params;
  if ((p.scope ?? 'bot').split(' ').includes('bot')) {
    url.searchParams.set('permissions', BOT_PERMISSIONS);
    if (p.guildId) url.searchParams.set('guild_id', p.guildId);
    if (p.disableGuildSelect) url.searchParams.set('disable_guild_select', 'true');
  }
  return url.toString();
}

// ── État signé (10 min) : protège le retour de Discord contre la falsification ──────────────

const key = (secret?: string) => new TextEncoder().encode(`discord-oauth:${secret ?? ''}`);

export type DiscordOAuthFlow = 'discover' | 'install';
export type DiscordOAuthState = {
  uid: number;
  tid: number;
  nonce: string;
  flow?: DiscordOAuthFlow;
  destinationId?: number;
  guildId?: string;
};

export async function signDiscordState(p: DiscordOAuthState, secret = process.env.AUTH_SECRET) {
  return new SignJWT({ ...p }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('10 minutes').sign(key(secret));
}

export async function verifyDiscordState(token: string, secret = process.env.AUTH_SECRET) {
  try {
    const { payload } = await jwtVerify(token, key(secret), { algorithms: ['HS256'] });
    const { uid, tid, nonce, flow, destinationId, guildId } = payload as {
      uid?: unknown; tid?: unknown; nonce?: unknown; flow?: unknown; destinationId?: unknown; guildId?: unknown;
    };
    if (typeof uid !== 'number' || typeof tid !== 'number' || typeof nonce !== 'string') return null;
    if (flow !== undefined && flow !== 'discover' && flow !== 'install') return null;
    if (destinationId !== undefined && (typeof destinationId !== 'number' || !Number.isInteger(destinationId))) return null;
    if (guildId !== undefined && (typeof guildId !== 'string' || !/^\d{5,25}$/.test(guildId))) return null;
    return {
      uid, tid, nonce,
      ...(flow ? { flow } : {}),
      ...(destinationId !== undefined ? { destinationId } : {}),
      ...(guildId ? { guildId } : {}),
    };
  } catch {
    return null;
  }
}

// ── Échange du code : Discord confirme le serveur choisi ──────────────────────────────────

export async function exchangeDiscordCode(p: { code: string; redirectUri: string }, env: Env = process.env, fetchFn: typeof fetch = fetch) {
  const response = await fetchFn(`${API}/oauth2/token`, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      authorization: `Basic ${Buffer.from(`${env.DISCORD_CLIENT_ID}:${env.DISCORD_CLIENT_SECRET}`).toString('base64')}`,
    },
    body: new URLSearchParams({ grant_type: 'authorization_code', code: p.code, redirect_uri: p.redirectUri }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`échange refusé (${response.status})`);
  const data = (await response.json()) as { guild?: { id?: string; name?: string } };
  if (!data.guild?.id) throw new Error('aucun serveur dans la réponse');
  return { guildId: String(data.guild.id), guildName: String(data.guild.name ?? 'Discord').slice(0, 80) };
}

/** Retourne uniquement les serveurs où l'utilisateur peut installer le bot ; le jeton OAuth est jeté ensuite. */
export async function exchangeDiscordGuilds(p: { code: string; redirectUri: string }, env: Env = process.env, fetchFn: typeof fetch = fetch): Promise<DiscordGuildCandidate[]> {
  const response = await fetchFn(`${API}/oauth2/token`, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      authorization: `Basic ${Buffer.from(`${env.DISCORD_CLIENT_ID}:${env.DISCORD_CLIENT_SECRET}`).toString('base64')}`,
    },
    body: new URLSearchParams({ grant_type: 'authorization_code', code: p.code, redirect_uri: p.redirectUri }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`échange refusé (${response.status})`);
  const token = (await response.json()) as { access_token?: string; token_type?: string };
  if (!token.access_token || !token.token_type) throw new Error('Discord n’a pas retourné de jeton utilisateur.');
  const guildResponse = await fetchFn(`${API}/users/@me/guilds`, {
    headers: { authorization: `${token.token_type} ${token.access_token}` },
    signal: AbortSignal.timeout(10000),
  });
  if (!guildResponse.ok) throw new Error(`lecture des serveurs refusée (${guildResponse.status})`);
  const guilds = (await guildResponse.json()) as {
    id?: unknown; name?: unknown; icon?: unknown; owner?: unknown; permissions?: unknown;
  }[];
  return guilds.flatMap((guild) => {
    if (typeof guild.id !== 'string' || !/^\d{5,25}$/.test(guild.id) || typeof guild.name !== 'string') return [];
    const permissions = typeof guild.permissions === 'string' && /^\d+$/.test(guild.permissions) ? BigInt(guild.permissions) : 0n;
    if (guild.owner !== true && (permissions & (8n | 32n)) === 0n) return [];
    return [{ id: guild.id, name: guild.name.slice(0, 100), icon: typeof guild.icon === 'string' ? guild.icon : null }];
  }).sort((a, b) => a.name.localeCompare(b.name));
}

export function discordGuildCandidatesOf(config: Config): DiscordGuildCandidate[] {
  try {
    const parsed = JSON.parse(config.guildCandidates ?? '[]') as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is DiscordGuildCandidate =>
      item !== null && typeof item === 'object'
      && typeof item.id === 'string' && /^\d{5,25}$/.test(item.id)
      && typeof item.name === 'string'
      && (item.icon === null || typeof item.icon === 'string'));
  } catch {
    return [];
  }
}

export function discordApi(botToken: string, fetchFn: typeof fetch = fetch): DiscordApi {
  return async (method, path, body) => {
    const response = await fetchFn(`${API}${path}`, {
      method,
      headers: { authorization: `Bot ${botToken}`, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    if (response.status === 204) return null;
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(`Discord ${method} ${path.split('/').slice(0, 3).join('/')} : ${response.status}`);
    return data;
  };
}

/** Cartographie uniquement les salons texte du serveur que le propriétaire vient d'autoriser. */
export async function inspectGuild(api: DiscordApi, guildId: string): Promise<DiscordGuildChannel[]> {
  const channels = (await api('GET', `/guilds/${guildId}/channels`)) as {
    id: string; type: number; name: string; parent_id?: string | null;
  }[];
  const categories = new Map(channels.filter((channel) => channel.type === 4).map((channel) => [channel.id, channel.name]));
  return channels
    .filter((channel) => channel.type === 0 || channel.type === 5)
    .map((channel) => ({
      id: channel.id,
      name: channel.name,
      parentId: channel.parent_id ?? null,
      parentName: channel.parent_id ? categories.get(channel.parent_id) ?? null : null,
    }))
    .sort((a, b) => (a.parentName ?? '').localeCompare(b.parentName ?? '') || a.name.localeCompare(b.name));
}

export function discordInventoryOf(config: Config): DiscordGuildChannel[] {
  try {
    const parsed = JSON.parse(config.guildInventory ?? '[]') as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is DiscordGuildChannel =>
      item !== null && typeof item === 'object'
      && typeof item.id === 'string' && /^\d{5,25}$/.test(item.id)
      && typeof item.name === 'string'
      && (item.parentId === null || typeof item.parentId === 'string')
      && (item.parentName === null || typeof item.parentName === 'string'));
  } catch {
    return [];
  }
}

export function discordRoutesOf(config: Config): DiscordEventRoutes {
  try {
    const parsed = JSON.parse(config.eventRoutes ?? '{}') as Record<string, unknown>;
    const routes: DiscordEventRoutes = {};
    for (const [event, channelId] of Object.entries(parsed)) {
      if (isDiscordEventType(event) && typeof channelId === 'string' && /^\d{5,25}$/.test(channelId)) routes[event] = channelId;
    }
    return routes;
  } catch {
    return {};
  }
}

export function discordChannelWebhooksOf(config: Config, secret = process.env.AUTH_SECRET): DiscordChannelWebhooks | null {
  if (!config.channelWebhooksEnc) return {};
  const decoded = decryptSecret(config.channelWebhooksEnc, secret, DISCORD_WEBHOOK_PURPOSE);
  if (!decoded) return null;
  try {
    const parsed = JSON.parse(decoded) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const result: DiscordChannelWebhooks = {};
    for (const [channelId, url] of Object.entries(parsed)) {
      if (!/^\d{5,25}$/.test(channelId) || typeof url !== 'string' || !WEBHOOK_URL.test(url)) return null;
      result[channelId] = url;
    }
    return result;
  } catch {
    return null;
  }
}

export function protectDiscordChannelWebhooks(webhooks: DiscordChannelWebhooks, secret = process.env.AUTH_SECRET): string {
  return encryptSecret(JSON.stringify(webhooks), secret, DISCORD_WEBHOOK_PURPOSE);
}

export function managedDiscordWebhooksOf(config: Config, secret = process.env.AUTH_SECRET): DiscordChannelWebhooks | null {
  const byChannel = discordChannelWebhooksOf(config, secret);
  if (!byChannel) return null;
  if (!config.webhooksEnc) return byChannel;
  const legacy = webhooksOf(config, secret);
  if (!legacy) return null;
  const channelMap = channelsOf(config);
  for (const [key, url] of Object.entries(legacy)) {
    const channelId = channelMap[key as ChannelKey];
    if (channelId && url) byChannel[channelId] = url;
  }
  return byChannel;
}

/** Crée un webhook Aumatly par salon choisi, après revérification de son appartenance au serveur. */
export async function configureGuildRoutes(
  api: DiscordApi,
  guildId: string,
  routes: DiscordEventRoutes,
  previousWebhooks: DiscordChannelWebhooks = {},
  webhookName = 'Aumatly',
) {
  const inventory = await inspectGuild(api, guildId);
  const available = new Set(inventory.map((channel) => channel.id));
  const entries = Object.entries(routes);
  if (entries.length === 0) throw new Error('Choisissez au moins un type d’information à envoyer.');
  for (const [event, channelId] of entries) {
    if (!isDiscordEventType(event) || !available.has(channelId)) throw new Error('Un salon choisi n’appartient plus à ce serveur.');
  }

  const selectedChannelIds = [...new Set(entries.map(([, channelId]) => channelId))];
  const webhooks: DiscordChannelWebhooks = {};
  const created: DiscordChannelWebhooks = {};
  try {
    for (const channelId of selectedChannelIds) {
      const existing = (await api('GET', `/channels/${channelId}/webhooks`)) as { id?: string; name?: string; token?: string }[];
      const previousUrl = previousWebhooks[channelId];
      const previousId = previousUrl?.match(WEBHOOK_URL)?.[1];
      if (previousId && existing.some((hook) => hook.id === previousId)) {
        webhooks[channelId] = previousUrl;
        continue;
      }
      const existingAumatly = existing.find((hook) => hook.name === webhookName && hook.id && hook.token);
      const webhook = existingAumatly ?? await api('POST', `/channels/${channelId}/webhooks`, { name: webhookName }) as { id?: string; token?: string };
      if (!webhook.id || !webhook.token) throw new Error('Discord n’a pas retourné le jeton d’un webhook créé.');
      const url = `https://discord.com/api/webhooks/${webhook.id}/${webhook.token}`;
      if (!WEBHOOK_URL.test(url)) throw new Error('Discord a retourné une URL de webhook invalide.');
      webhooks[channelId] = url;
      if (!existingAumatly) created[channelId] = url;
    }
  } catch (error) {
    try {
      await deleteChannelWebhooks(api, created);
    } catch {
      throw new Error('La configuration a échoué et le nettoyage des webhooks temporaires a également échoué.');
    }
    throw error;
  }
  return { inventory, routes, webhooks, createdWebhooks: created };
}

export async function deleteChannelWebhooks(api: DiscordApi, webhooks: DiscordChannelWebhooks): Promise<void> {
  for (const url of Object.values(webhooks)) {
    const match = url.match(WEBHOOK_URL);
    if (!match) throw new Error('Discord : webhook enregistré invalide ; suppression annulée.');
    try {
      await api('DELETE', `/webhooks/${match[1]}`);
    } catch (error) {
      if (!(error instanceof Error) || !/: 404$/.test(error.message)) throw error;
    }
  }
}

export function channelsOf(config: Config): Partial<Record<ChannelKey, string>> {
  try {
    return JSON.parse(config.channels ?? '{}');
  } catch {
    return {};
  }
}

/** Déchiffre uniquement les webhooks possédés par Aumatly, conservés chiffrés dans la configuration. */
export function webhooksOf(config: Config, secret = process.env.AUTH_SECRET): DiscordWebhooks | null {
  if (!config.webhooksEnc) return {};
  const decoded = decryptSecret(config.webhooksEnc, secret);
  if (!decoded) return null;
  try {
    const parsed = JSON.parse(decoded) as Record<string, unknown>;
    const result: DiscordWebhooks = {};
    for (const channel of DISCORD_CHANNELS) {
      const value = parsed[channel.key];
      if (typeof value !== 'string' || !WEBHOOK_URL.test(value)) return null;
      result[channel.key as DiscordWebhookKey] = value;
    }
    return result;
  } catch {
    return null;
  }
}
