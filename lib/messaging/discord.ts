/**
 * Discord en un clic. Une seule application « Aumatly » pour toute la plateforme (créée une fois par le fondateur) :
 * le prestataire appuie sur « Connecter Discord », choisit son serveur, accepte, et c'est fini. Le robot crée
 * lui-même une catégorie « Aumatly » avec un salon par type de message, et explique chaque salon.
 */
import { SignJWT, jwtVerify } from 'jose';
import { CHANNELS, type ChannelKey } from './channels';

type Env = Record<string, string | undefined>;
type Config = Record<string, string>;
export type DiscordApi = (method: 'GET' | 'POST' | 'DELETE' | 'PUT', path: string, body?: unknown) => Promise<any>;

const API = 'https://discord.com/api/v10';
// Voir les salons (1024), écrire (2048), gérer les salons (16) et les messages pour épingler (8192),
// liens intégrés (16384), lire l'historique (65536). Rien d'autre : ni administrateur, ni modération.
export const BOT_PERMISSIONS = String(16 + 1024 + 2048 + 8192 + 16384 + 65536);
export const DISCORD_STATE_COOKIE = 'discord_oauth';

export function discordConfigured(env: Env = process.env): boolean {
  return Boolean(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET && env.DISCORD_BOT_TOKEN);
}

export const isDiscordBot = (kind: string, config: Config) => kind === 'discord' && config.mode === 'bot';

export function discordRedirectUri(baseUrl: string) {
  return `${baseUrl.replace(/\/$/, '')}/api/discord/callback`;
}

export function authorizeUrl(p: { clientId: string; redirectUri: string; state: string }) {
  const url = new URL('https://discord.com/oauth2/authorize');
  url.search = new URLSearchParams({
    client_id: p.clientId, scope: 'bot', permissions: BOT_PERMISSIONS, response_type: 'code',
    redirect_uri: p.redirectUri, state: p.state, integration_type: '0',
  }).toString();
  return url.toString();
}

// ── État signé (10 min) : protège le retour de Discord contre la falsification ──────────────

const key = (secret?: string) => new TextEncoder().encode(`discord-oauth:${secret ?? ''}`);

export async function signDiscordState(p: { uid: number; tid: number; nonce: string }, secret = process.env.AUTH_SECRET) {
  return new SignJWT({ ...p }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('10 minutes').sign(key(secret));
}

export async function verifyDiscordState(token: string, secret = process.env.AUTH_SECRET) {
  try {
    const { payload } = await jwtVerify(token, key(secret), { algorithms: ['HS256'] });
    const { uid, tid, nonce } = payload as { uid?: unknown; tid?: unknown; nonce?: unknown };
    return typeof uid === 'number' && typeof tid === 'number' && typeof nonce === 'string' ? { uid, tid, nonce } : null;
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

/** Le robot installe Aumatly sur le serveur : une catégorie, un salon par type de message, un mot d'accueil dans chacun. */
export async function setupGuild(api: DiscordApi, guildId: string, teamName: string, previous: Partial<Record<ChannelKey, string>> = {}) {
  const existing = (await api('GET', `/guilds/${guildId}/channels`)) as { id: string; type: number; name: string; parent_id?: string | null }[];
  const known = new Set(existing.map((channel) => channel.id));
  let category = existing.find((channel) => channel.type === 4 && channel.name.toLowerCase() === 'aumatly');
  category ??= await api('POST', `/guilds/${guildId}/channels`, { name: 'Aumatly', type: 4 });

  const channels: Partial<Record<ChannelKey, string>> = {};
  // Discord ne permet pas d'écrire au robot sans connexion permanente : le salon « Consignes » n'est pas créé ici.
  for (const channel of CHANNELS.filter((c) => !c.inbound)) {
    const reuse = previous[channel.key] && known.has(previous[channel.key]!)
      ? previous[channel.key]
      : existing.find((c) => c.type === 0 && c.parent_id === category!.id && c.name === channel.discordName)?.id;
    if (reuse) { channels[channel.key] = reuse; continue; }
    const created = await api('POST', `/guilds/${guildId}/channels`, {
      name: channel.discordName, type: 0, parent_id: category!.id, topic: channel.welcome.slice(0, 1000),
    });
    channels[channel.key] = created.id;
    const welcome = await api('POST', `/channels/${created.id}/messages`, {
      content: `**${channel.label}** — ${channel.welcome}\n_Aumatly, l’assistant de ${teamName}._`,
    });
    await api('PUT', `/channels/${created.id}/pins/${welcome.id}`).catch(() => undefined);
  }
  return channels;
}

export function channelsOf(config: Config): Partial<Record<ChannelKey, string>> {
  try {
    return JSON.parse(config.channels ?? '{}');
  } catch {
    return {};
  }
}

/** Quand le prestataire supprime la connexion, le robot quitte son serveur. */
export async function leaveGuild(api: DiscordApi, guildId: string) {
  await api('DELETE', `/users/@me/guilds/${guildId}`).catch(() => undefined);
}
