import 'server-only';

// Discord en un clic : le prestataire choisit son serveur sur la page de Discord ; le bot Aumatly y
// crée une catégorie « Aumatly » et quatre salons (demandes, relances, devis, rapports), chacun avec
// son webhook « Aumatly ». Ensuite, chaque type de message arrive dans le bon salon.
// API : https://discord.com/developers/docs (v10). Le jeton du bot ne quitte jamais le serveur.

import { SignJWT, jwtVerify } from 'jose';
import { hkdfSync } from 'node:crypto';
import { DISCORD_CHANNELS } from './bots';

const API = 'https://discord.com/api/v10';
// Voir les salons, envoyer des messages, intégrer des liens, gérer les salons et les webhooks.
export const DISCORD_PERMISSIONS = String(1024 + 2048 + 16384 + 16 + 536870912);

const key = () => new Uint8Array(Buffer.from(hkdfSync('sha256', process.env.AUTH_SECRET ?? '', 'aumatly', 'discord-state-v1', 32)));

export async function signDiscordState(payload: { uid: number; tid: number }): Promise<string> {
  return new SignJWT(payload).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('10 minutes').sign(key());
}

export async function verifyDiscordState(token: string): Promise<{ uid: number; tid: number } | null> {
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ['HS256'] });
    return typeof payload.uid === 'number' && typeof payload.tid === 'number' ? { uid: payload.uid, tid: payload.tid } : null;
  } catch {
    return null;
  }
}

export function discordAuthorizeUrl(redirectUri: string, state: string): string {
  const url = new URL('https://discord.com/oauth2/authorize');
  url.search = new URLSearchParams({
    client_id: process.env.DISCORD_CLIENT_ID!, scope: 'bot', permissions: DISCORD_PERMISSIONS,
    response_type: 'code', redirect_uri: redirectUri, state, integration_type: '0',
  }).toString();
  return url.toString();
}

async function discord<T>(path: string, init: RequestInit = {}): Promise<T | null> {
  try {
    const response = await fetch(`${API}${path}`, {
      ...init,
      headers: { authorization: `Bot ${process.env.DISCORD_BOT_TOKEN}`, 'content-type': 'application/json', ...(init.headers ?? {}) },
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

/** Échange le code d'autorisation : prouve que le prestataire a bien ajouté le bot à CE serveur. */
export async function exchangeDiscordCode(code: string, redirectUri: string): Promise<{ id: string; name: string } | null> {
  try {
    const response = await fetch(`${API}/oauth2/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, client_id: process.env.DISCORD_CLIENT_ID!, client_secret: process.env.DISCORD_CLIENT_SECRET! }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { guild?: { id?: string; name?: string } };
    return data.guild?.id ? { id: data.guild.id, name: data.guild.name ?? 'Discord' } : null;
  } catch {
    return null;
  }
}

type Channel = { id: string; name: string; type: number; parent_id?: string | null };

/** Catégorie « Aumatly », ses salons et leurs webhooks (réutilisés s'ils existent déjà). */
export async function setupDiscordGuild(guildId: string): Promise<Record<string, string> | null> {
  const existing = (await discord<Channel[]>(`/guilds/${guildId}/channels`)) ?? [];
  const category = existing.find((channel) => channel.type === 4 && channel.name.toLowerCase() === 'aumatly')
    ?? await discord<Channel>(`/guilds/${guildId}/channels`, { method: 'POST', body: JSON.stringify({ name: 'Aumatly', type: 4 }) });
  if (!category) return null;
  const webhooks: Record<string, string> = {};
  for (const spec of DISCORD_CHANNELS) {
    const channel = existing.find((item) => item.type === 0 && item.parent_id === category.id && item.name === spec.name)
      ?? await discord<Channel>(`/guilds/${guildId}/channels`, { method: 'POST', body: JSON.stringify({ name: spec.name, type: 0, parent_id: category.id, topic: spec.topic }) });
    if (!channel) return null;
    const hook = await discord<{ id: string; token?: string }>(`/channels/${channel.id}/webhooks`, { method: 'POST', body: JSON.stringify({ name: 'Aumatly' }) });
    if (!hook?.token) return null;
    webhooks[`webhook_${spec.key}`] = `https://discord.com/api/webhooks/${hook.id}/${hook.token}`;
  }
  return webhooks;
}
