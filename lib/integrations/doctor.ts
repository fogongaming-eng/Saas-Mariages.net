/**
 * Agent de connexion : vérifie chaque connexion de la plateforme avec de vrais appels aux services, répare seul ce
 * qui peut l'être (secrets manquants, profil du robot Telegram, adresse de retour Discord…) et, pour le reste,
 * dit exactement quoi faire. Il n'affirme jamais qu'une connexion marche sans l'avoir vérifiée.
 *
 * Déterministe (règle 4) : aucune IA ici. Les états suivent ceux demandés par le fondateur.
 */
import { randomBytes } from 'node:crypto';
import { cloudCheck, cloudConfig } from '@/lib/ai/cloud';
import { temporalConnectionOptions, temporalIsRequired, temporalNamespace } from '@/temporal/connection';
import { vllmConfig, vllmAvailable } from '@/lib/ai/vllm';
import { anthropicPaidEnabled, anthropicPaidSetupIssue } from '@/lib/ai/anthropic-policy';
import { backupPaths, lastVerified, readJournal } from '@/lib/db/sauvegarde-journal';

export type ConnectionState =
  | 'requise' // rien n'est configuré
  | 'en_attente' // autorisation à donner (par le fondateur ou le pro)
  | 'operationnelle' // vérifiée par un appel réel
  | 'action_manuelle' // une étape que seul un humain peut faire, décrite précisément
  | 'erreur' // configurée mais refusée par le service
  | 'facultative'; // non configurée, l'application marche sans

export type Check = {
  id: string;
  label: string;
  state: ConnectionState;
  detail: string;
  /** Ce que la personne doit faire, quand le système ne peut pas le faire seul. */
  todo?: string;
  /** Page à ouvrir pour cette étape. */
  url?: string;
  /** Réparations faites automatiquement pendant ce passage. */
  repaired?: string[];
};

export type Env = Record<string, string | undefined>;
type Fetch = typeof fetch;

export type DoctorContext = {
  env: Env;
  fetch?: Fetch;
  /** Écrit des variables dans .env (CLI) ; absent = lecture seule (interface). */
  writeEnv?: (values: Record<string, string>) => void;
  /** Vérifie la base de données ; absent = non vérifiée. */
  pingDatabase?: () => Promise<void>;
  /** Vérifie Temporal par un appel API ; injectable pour les tests. */
  pingTemporal?: () => Promise<void>;
  /** Réparer automatiquement ce qui peut l'être (par défaut : oui si writeEnv est fourni). */
  repair?: boolean;
};

const base = (env: Env) => (env.BASE_URL || 'http://localhost:3000').trim().replace(/\/$/, '');
const secret = () => randomBytes(32).toString('base64url');

async function json(fetchFn: Fetch, url: string, init?: RequestInit) {
  const response = await fetchFn(url, { ...init, signal: AbortSignal.timeout(10_000) });
  const body = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, body: body as any };
}

// ── Socle : secrets et adresse ─────────────────────────────────────────────────────────────

export async function checkSecrets(ctx: DoctorContext): Promise<Check> {
  const missing = ['AUTH_SECRET', 'CRON_SECRET', 'CONNECTOR_SECRET'].filter((key) => (ctx.env[key] ?? '').length < 16);
  if (missing.length === 0) return { id: 'secrets', label: 'Secrets de l’application', state: 'operationnelle', detail: 'AUTH_SECRET, CRON_SECRET et CONNECTOR_SECRET présents.' };
  if (ctx.writeEnv && ctx.repair !== false) {
    const values = Object.fromEntries(missing.map((key) => [key, secret()]));
    ctx.writeEnv(values);
    Object.assign(ctx.env, values);
    return { id: 'secrets', label: 'Secrets de l’application', state: 'operationnelle', detail: 'Secrets créés et enregistrés dans .env.', repaired: missing.map((key) => `${key} créé`) };
  }
  return { id: 'secrets', label: 'Secrets de l’application', state: 'erreur', detail: `Manquant : ${missing.join(', ')}. Sans AUTH_SECRET, personne ne peut se connecter.`, todo: 'Lancez « npm run connexions » : les secrets sont créés automatiquement.' };
}

export function checkBaseUrl(ctx: DoctorContext): Check {
  const value = base(ctx.env);
  let url: URL;
  try { url = new URL(value); } catch {
    return { id: 'adresse', label: 'Adresse du site', state: 'erreur', detail: `BASE_URL illisible : « ${value} ».`, todo: 'Mettez BASE_URL=http://localhost:3000 dans .env (ou l’adresse publique en https).' };
  }
  const local = ['localhost', '127.0.0.1'].includes(url.hostname);
  if (!local && url.protocol !== 'https:') {
    return { id: 'adresse', label: 'Adresse du site', state: 'erreur', detail: `${value} n’est pas en https : les navigateurs refuseront la session.`, todo: 'Utilisez l’adresse en https.' };
  }
  return { id: 'adresse', label: 'Adresse du site', state: 'operationnelle', detail: local ? `${value} (ouvrez toujours cette adresse exacte, pas 127.0.0.1).` : value };
}

export async function checkDatabase(ctx: DoctorContext): Promise<Check> {
  const url = ctx.env.POSTGRES_URL;
  let host = '';
  try { host = url ? new URL(url).hostname : ''; } catch { host = 'adresse illisible'; }
  const local = ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(host);
  const where = !url ? 'base locale de secours (.data)' : local ? 'moteur PostgreSQL d’Aumatly (cet ordinateur)' : `PostgreSQL externe (${host})`;
  if (!ctx.pingDatabase) return { id: 'base', label: 'Base de données', state: 'operationnelle', detail: where };
  try {
    await ctx.pingDatabase();
    return { id: 'base', label: 'Base de données', state: 'operationnelle', detail: `${where} : joignable.` };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const hint = /password|authentication/i.test(message) ? 'mot de passe refusé.'
      : /ENOTFOUND|EAI_AGAIN|timeout|ECONNREFUSED/i.test(message) ? (local ? 'moteur arrêté.' : 'serveur injoignable (connexion internet ?).')
      : message.slice(0, 160);
    return {
      id: 'base', label: 'Base de données', state: 'erreur', detail: `${where} : ${hint}`,
      todo: local || !url
        ? 'Lancez Aumatly avec « npm run demarrer » : il démarre son moteur PostgreSQL tout seul.'
        : 'Vérifiez POSTGRES_URL dans .env, ou retirez-le pour utiliser le moteur PostgreSQL d’Aumatly.',
    };
  }
}

// ── Sauvegardes ─────────────────────────────────────────────────────────────────────────────

/** Âge et état de la dernière sauvegarde vérifiée (journal écrit par « npm run sauvegarde »). */
export function checkBackups(ctx: DoctorContext, now = new Date()): Check {
  const label = 'Sauvegardes';
  const url = ctx.env.POSTGRES_URL;
  let host = '';
  try { host = url ? new URL(url).hostname : ''; } catch { host = ''; }
  if (!url || !['127.0.0.1', 'localhost', '::1', '[::1]'].includes(host)) {
    return { id: 'sauvegardes', label, state: 'facultative', detail: url ? 'Base externe : ses sauvegardes relèvent de son hébergeur.' : 'Base locale de secours : rien à sauvegarder ici.' };
  }
  const entries = readJournal(backupPaths(ctx.env).dir);
  const last = lastVerified(entries);
  const latest = entries.at(-1);
  if (!last) {
    return {
      id: 'sauvegardes', label, state: latest?.error ? 'erreur' : 'en_attente',
      detail: latest?.error ? `Aucune sauvegarde vérifiée ; dernier essai : ${latest.error}` : 'Aucune sauvegarde pour l’instant : « npm run demarrer » en fait une chaque jour, la première juste après son démarrage.',
      todo: 'Pour en faire une tout de suite : « npm run sauvegarde ».',
    };
  }
  const hours = Math.round((now.getTime() - new Date(last.createdAt).getTime()) / 3_600_000);
  const age = hours < 1 ? 'il y a moins d’une heure' : `il y a ${hours} h`;
  const copy = last.copied ? 'copie hors de cet ordinateur faite' : 'aucune copie hors de cet ordinateur (AUMATLY_SAUVEGARDE_COPIE)';
  if (hours > 26) {
    return {
      id: 'sauvegardes', label, state: 'erreur',
      detail: `Dernière sauvegarde vérifiée ${age}${latest?.error ? ` ; dernier essai : ${latest.error}` : ''}.`,
      todo: 'Lancez « npm run sauvegarde » : il dit la raison et en refait une.',
    };
  }
  return { id: 'sauvegardes', label, state: 'operationnelle', detail: `Dernière sauvegarde vérifiée ${age} (${last.tables} tables, ${last.rows} lignes) ; ${copy}.` };
}

// ── IA ──────────────────────────────────────────────────────────────────────────────────────

export async function checkAi(ctx: DoctorContext): Promise<Check> {
  const fetchFn = ctx.fetch ?? fetch;
  // IA des tâches de données (Gemini, sinon Grok) : vérifiée par un vrai appel chez le fournisseur.
  const cloud = cloudConfig('data', ctx.env);
  if (cloud) {
    const state = await cloudCheck(fetchFn, ctx.env);
    if (state === 'operationnelle') return { id: 'ia', label: 'IA', state: 'operationnelle', detail: `${cloud.label}, modèle « ${cloud.model} » (données) et « ${cloudConfig('drive', ctx.env)!.model} » (Drive).` };
    if (state === 'cle_refusee') {
      return {
        id: 'ia', label: 'IA', state: 'erreur', detail: `Clé ${cloud.label} refusée.`,
        todo: cloud.name === 'gemini' ? 'Recréez une clé dans Google AI Studio et remplacez GEMINI_API_KEY dans .env.' : 'Recréez une clé xAI et remplacez XAI_API_KEY dans .env.',
        url: cloud.name === 'gemini' ? 'https://aistudio.google.com/apikey' : 'https://console.x.ai',
      };
    }
    if (state === 'modele_absent') {
      const variable = cloud.name === 'gemini' ? 'GEMINI_MODEL' : 'XAI_MODEL';
      return {
        id: 'ia', label: 'IA', state: 'erreur', detail: `Le modèle « ${cloud.model} » n’est pas ouvert à cette clé ${cloud.label}.`,
        todo: `Choisissez un modèle listé par le fournisseur dans ${variable} (fichier .env), ou recréez la clé dans un nouveau projet.`,
      };
    }
    return { id: 'ia', label: 'IA', state: 'action_manuelle', detail: `${cloud.label} ne répond pas pour l’instant.`, todo: 'Vérifiez la connexion Internet de cet ordinateur, puis relancez Aumatly.' };
  }
  const model = ctx.env.OLLAMA_MODEL;
  if (model) {
    const url = (ctx.env.OLLAMA_URL || 'http://localhost:11434').replace(/\/$/, '');
    try {
      const { body } = await json(fetchFn, `${url}/api/tags`);
      const names: string[] = (body.models ?? []).map((m: { name?: string }) => m.name ?? '');
      if (names.some((n) => n === model || n.startsWith(`${model}:`))) {
        return { id: 'ia', label: 'IA', state: 'operationnelle', detail: `Ollama, modèle « ${model} ».` };
      }
      return { id: 'ia', label: 'IA', state: 'erreur', detail: `Modèle « ${model} » absent d’Ollama (présents : ${names.join(', ') || 'aucun'}).`, todo: `Dans le Terminal : ollama pull ${model}.` };
    } catch {
      return { id: 'ia', label: 'IA', state: 'action_manuelle', detail: 'Ollama ne répond pas.', todo: `Lancez « ollama serve », puis « ollama pull ${model} ».` };
    }
  }
  const vllm = vllmConfig(ctx.env);
  if (vllm) {
    if (await vllmAvailable(fetchFn, ctx.env)) {
      return { id: 'ia', label: 'IA', state: 'operationnelle', detail: `vLLM, modèle « ${vllm.model} » (${vllm.baseUrl}).` };
    }
    return {
      id: 'ia', label: 'IA', state: 'action_manuelle',
      detail: `vLLM ne répond pas ou le modèle « ${vllm.model} » n’est pas servi (${vllm.baseUrl}).`,
      todo: 'Vérifiez le serveur compatible OpenAI, VLLM_BASE_URL, VLLM_MODEL et, si nécessaire, VLLM_API_KEY.',
    };
  }
  if (ctx.env.ANTHROPIC_API_KEY || ctx.env.ANTHROPIC_AUTH_TOKEN) {
    const setupIssue = anthropicPaidSetupIssue(ctx.env);
    if (setupIssue) {
      return {
        id: 'ia', label: 'IA', state: 'action_manuelle',
        detail: 'Claude externe est désactivé par défaut pour éviter toute facturation non prévue.',
        todo: setupIssue,
      };
    }
    const headers = {
      ...(ctx.env.ANTHROPIC_API_KEY ? { 'x-api-key': ctx.env.ANTHROPIC_API_KEY } : { authorization: `Bearer ${ctx.env.ANTHROPIC_AUTH_TOKEN}` }),
      'anthropic-version': '2023-06-01',
    };
    const { ok } = await json(fetchFn, 'https://api.anthropic.com/v1/models', { headers }).catch(() => ({ ok: false }));
    return ok && anthropicPaidEnabled(ctx.env) ? { id: 'ia', label: 'IA', state: 'operationnelle', detail: 'Claude (facturation activée explicitement, clé et tarifs vérifiés).' }
      : { id: 'ia', label: 'IA', state: 'erreur', detail: 'Clé Anthropic refusée.', todo: 'Recréez une clé et lancez « npm run connexions ».', url: 'https://console.anthropic.com/settings/keys' };
  }
  return {
    id: 'ia', label: 'IA', state: 'facultative',
    detail: 'Aucune IA : les brouillons de secours et les modèles restent disponibles, mais rien n’est prérempli automatiquement.',
    todo: 'Recommandé : une clé Gemini (Google AI Studio, facturation activée) dans .env, GEMINI_API_KEY=… ; sinon Ollama (OLLAMA_MODEL), vLLM ou Claude avec activation explicite.',
    url: 'https://aistudio.google.com/apikey',
  };
}

// ── Google ──────────────────────────────────────────────────────────────────────────────────

export const googleRedirect = (env: Env) => `${base(env)}/api/google/callback`;

/**
 * Vérifie les identifiants OAuth sans compte utilisateur : Google répond « invalid_grant » pour le faux code
 * quand le client est reconnu. Cela ne prouve ni le consentement ni la connexion d'une boîte.
 */
export async function checkGoogle(ctx: DoctorContext): Promise<Check> {
  const fetchFn = ctx.fetch ?? fetch;
  const id = ctx.env.GOOGLE_CLIENT_ID?.trim();
  const sec = ctx.env.GOOGLE_CLIENT_SECRET?.trim();
  const redirect = googleRedirect(ctx.env);
  const setup = 'https://console.cloud.google.com/apis/credentials';
  if (!id || !sec) {
    return {
      id: 'google', label: 'Google (Gmail, Agenda, Docs)', state: 'requise',
      detail: 'L’identifiant Google d’Aumatly n’est pas encore créé : le bouton « Connecter Google » ne peut pas fonctionner.',
      todo: `Une seule fois : « npm run connexions » vous guide (5 minutes). Adresse de retour à déclarer : ${redirect}`,
      url: setup,
    };
  }
  try {
    const { body } = await json(fetchFn, ctx.env.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', code: 'verification-aumatly', client_id: id, client_secret: sec, redirect_uri: redirect }),
    });
    if (body.error === 'invalid_client' || body.error === 'unauthorized_client') {
      return { id: 'google', label: 'Google (Gmail, Agenda, Docs)', state: 'erreur', detail: 'Google refuse l’identifiant ou le secret (mal recopiés, ou client supprimé).', todo: 'Recopiez-les avec « npm run connexions ».', url: setup };
    }
    if (body.error === 'redirect_uri_mismatch') {
      return { id: 'google', label: 'Google (Gmail, Agenda, Docs)', state: 'action_manuelle', detail: `Adresse de retour non déclarée chez Google.`, todo: `Dans la console Google, identifiant OAuth → « URI de redirection autorisés » → ajoutez exactement : ${redirect}`, url: setup };
    }
    return {
      id: 'google', label: 'Google (Gmail, Agenda, Docs)', state: 'action_manuelle',
      detail: `Identifiants OAuth reconnus ; aucune boîte Google n’est réputée connectée sans consentement réel. L’URL de retour doit également correspondre à ${redirect}.`,
      todo: 'Dans Connexions, cliquez sur Google, cochez les services voulus et terminez le consentement sur accounts.google.com avec le titulaire du compte.',
      url: `${base(ctx.env)}/dashboard/automatisations`,
    };
  } catch {
    return { id: 'google', label: 'Google (Gmail, Agenda, Docs)', state: 'erreur', detail: 'Google injoignable (connexion internet ?).' };
  }
}

// ── Telegram ────────────────────────────────────────────────────────────────────────────────

async function telegram(fetchFn: Fetch, token: string, method: string, body: unknown = {}) {
  const { body: data } = await json(fetchFn, `https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  if (!data.ok) throw new Error(`${method} : ${data.description ?? 'refusé'}`);
  return data.result;
}

export async function checkTelegram(ctx: DoctorContext): Promise<Check> {
  const fetchFn = ctx.fetch ?? fetch;
  const token = ctx.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token || !/^\d+:[\w-]{20,}$/.test(token)) {
    return {
      id: 'telegram', label: 'Telegram en un clic', state: 'requise',
      detail: 'Le robot Aumatly n’existe pas encore (TELEGRAM_BOT_TOKEN absent).',
      todo: 'Une seule fois : « npm run connexions » ouvre @BotFather et vous dit quoi écrire (2 minutes).',
      url: 'https://t.me/BotFather',
    };
  }
  let me: { username: string };
  try { me = await telegram(fetchFn, token, 'getMe'); } catch {
    return { id: 'telegram', label: 'Telegram en un clic', state: 'erreur', detail: 'Telegram refuse le jeton du robot (révoqué ou mal recopié).', todo: 'Dans @BotFather : /token, puis « npm run connexions ».', url: 'https://t.me/BotFather' };
  }
  const repaired: string[] = [];
  if (ctx.repair !== false) {
    if (ctx.env.TELEGRAM_BOT_USERNAME !== me.username && ctx.writeEnv) {
      ctx.writeEnv({ TELEGRAM_BOT_USERNAME: me.username });
      ctx.env.TELEGRAM_BOT_USERNAME = me.username;
      repaired.push(`TELEGRAM_BOT_USERNAME=${me.username}`);
    }
    const commands = await telegram(fetchFn, token, 'getMyCommands').catch(() => []);
    if (!Array.isArray(commands) || commands.length === 0) {
      await telegram(fetchFn, token, 'setMyCommands', { commands: [
        { command: 'consignes', description: 'Voir vos consignes pour l’IA' },
        { command: 'oublier', description: 'Retirer une consigne (ex. /oublier 2)' },
        { command: 'aide', description: 'Aide' },
      ] }).then(() => repaired.push('commandes du robot')).catch(() => undefined);
    }
    const https = base(ctx.env).startsWith('https://');
    const info = await telegram(fetchFn, token, 'getWebhookInfo').catch(() => null);
    const wanted = https ? `${base(ctx.env)}/api/telegram/webhook` : '';
    if (info && (info.url ?? '') !== wanted) {
      if (https && ctx.env.TELEGRAM_WEBHOOK_SECRET) {
        await telegram(fetchFn, token, 'setWebhook', { url: wanted, secret_token: ctx.env.TELEGRAM_WEBHOOK_SECRET, allowed_updates: ['message', 'callback_query'] })
          .then(() => repaired.push('réception en ligne (webhook)')).catch(() => undefined);
      } else if (!https) {
        // En local, un ancien webhook empêche la lecture des messages : on le retire.
        await telegram(fetchFn, token, 'deleteWebhook').then(() => repaired.push('ancien webhook retiré (mode local)')).catch(() => undefined);
      }
    }
  }
  return {
    id: 'telegram', label: 'Telegram en un clic', state: 'operationnelle',
    detail: `Robot @${me.username} vérifié.${base(ctx.env).startsWith('https://') ? '' : ' En local, les messages sont lus par « npm run demarrer ».'}`,
    repaired: repaired.length ? repaired : undefined,
  };
}

// ── Discord ─────────────────────────────────────────────────────────────────────────────────

export const discordRedirect = (env: Env) => `${base(env)}/api/discord/callback`;

export async function checkDiscord(ctx: DoctorContext): Promise<Check> {
  const fetchFn = ctx.fetch ?? fetch;
  const { DISCORD_CLIENT_ID: id, DISCORD_CLIENT_SECRET: sec, DISCORD_BOT_TOKEN: token } = ctx.env;
  const portal = 'https://discord.com/developers/applications';
  if (!id || !sec || !token) {
    return {
      id: 'discord', label: 'Discord en un clic', state: 'requise',
      detail: 'La configuration de l’application Discord d’Aumatly doit être terminée une seule fois.',
      todo: 'Le propriétaire crée l’application dans le Developer Portal (cette connexion ne redirige pas vers Aumatly), puis lance « npm run connexions -- --discord » pour vérifier et enregistrer ses identifiants.', url: portal,
    };
  }
  const headers = { authorization: `Bot ${token}`, 'content-type': 'application/json' };
  const app = await json(fetchFn, 'https://discord.com/api/v10/applications/@me', { headers }).catch(() => null);
  if (!app || !app.ok) {
    return { id: 'discord', label: 'Discord en un clic', state: 'erreur', detail: 'Discord refuse le jeton du robot (réinitialisé ou mal recopié).', todo: 'Portail Discord → Bot → Reset Token, puis « npm run connexions ».', url: portal };
  }
  if (String(app.body.id) !== String(id)) {
    return { id: 'discord', label: 'Discord en un clic', state: 'erreur', detail: 'Le jeton du robot appartient à une autre application que DISCORD_CLIENT_ID.', todo: 'Recopiez l’« Application ID » de la même application.', url: portal };
  }
  const redirect = discordRedirect(ctx.env);
  const uris: string[] = app.body.redirect_uris ?? [];
  const repaired: string[] = [];
  if (!uris.includes(redirect)) {
    if (ctx.repair === false) {
      return { id: 'discord', label: 'Discord en un clic', state: 'action_manuelle', detail: 'Adresse de retour non déclarée chez Discord.', todo: `Portail Discord → OAuth2 → Redirects → ajoutez ${redirect}`, url: portal };
    }
    // Discord ne documente pas cette modification par le robot : on essaie, puis on relit pour ne rien affirmer à tort.
    await json(fetchFn, 'https://discord.com/api/v10/applications/@me', { method: 'PATCH', headers, body: JSON.stringify({ redirect_uris: [...uris, redirect] }) }).catch(() => null);
    const reread = await json(fetchFn, 'https://discord.com/api/v10/applications/@me', { headers }).catch(() => null);
    if (!(reread?.body?.redirect_uris ?? []).includes(redirect)) {
      return { id: 'discord', label: 'Discord en un clic', state: 'action_manuelle', detail: 'Adresse de retour non déclarée, et Discord refuse que le robot l’ajoute lui-même.', todo: `Portail Discord → OAuth2 → Redirects → ajoutez ${redirect}`, url: portal };
    }
    repaired.push(`adresse de retour ${redirect} déclarée`);
  }
  return { id: 'discord', label: 'Discord en un clic', state: 'operationnelle', detail: `Application « ${app.body.name} » vérifiée.`, repaired: repaired.length ? repaired : undefined };
}

// ── Temporal et robot Mariages.net ─────────────────────────────────────────────────────────

/** Le serveur Temporal répond-il ? (connexion TCP, sans rien modifier) */
export async function checkTemporal(ctx: DoctorContext): Promise<Check> {
  const required = temporalIsRequired(ctx.env);
  if (ctx.env.TEMPORAL_DISABLED === 'true') {
    return {
      id: 'temporal', label: 'Temporal (workflows)', state: required ? 'erreur' : 'facultative',
      detail: required ? 'Temporal est obligatoire mais désactivé.' : 'Désactivé (TEMPORAL_DISABLED=true) : mode direct.',
      todo: required ? 'Retirez TEMPORAL_DISABLED ou remettez TEMPORAL_REQUIRED à false.' : undefined,
    };
  }
  if (!ctx.env.POSTGRES_URL) {
    return {
      id: 'temporal', label: 'Temporal (workflows)', state: required ? 'erreur' : 'facultative',
      detail: required
        ? 'Temporal est obligatoire mais POSTGRES_URL est absent : PGlite ne peut pas être partagé avec le worker.'
        : 'En pause avec la base locale (un seul programme peut l’ouvrir). Mode direct : tout fonctionne, sans reprise durable.',
      todo: required ? 'Lancez « npm run demarrer » : il démarre le moteur PostgreSQL, puis Temporal.' : 'Avec le moteur PostgreSQL d’Aumatly, « npm run demarrer » lance Temporal tout seul.',
    };
  }
  const address = ctx.env.TEMPORAL_ADDRESS || 'localhost:7233';
  try {
    if (ctx.pingTemporal) {
      await ctx.pingTemporal();
    } else {
      const { Client, Connection } = await import('@temporalio/client');
      const connection = await Connection.connect(temporalConnectionOptions(ctx.env));
      try {
        const client = new Client({ connection, namespace: temporalNamespace(ctx.env) });
        await client.workflow.count();
      } finally {
        await connection.close();
      }
    }
    return { id: 'temporal', label: 'Temporal (workflows)', state: 'operationnelle', detail: `API Temporal et espace « ${temporalNamespace(ctx.env)} » vérifiés (${address}).` };
  } catch {
    // Pendant « npm run demarrer », ce bilan passe avant le lancement de Temporal : ce n'est pas une panne.
    if (!required && ctx.env.AUMATLY_DEMARRAGE === '1') {
      return { id: 'temporal', label: 'Temporal (workflows)', state: 'en_attente', detail: 'Lancé juste après ce bilan par « npm run demarrer ».' };
    }
    return {
      id: 'temporal', label: 'Temporal (workflows)', state: required ? 'erreur' : 'action_manuelle',
      detail: `L’API Temporal ne répond pas correctement (${address}, espace « ${temporalNamespace(ctx.env)} »).`,
      todo: 'Vérifiez TEMPORAL_ADDRESS, TLS/clé API et le namespace, puis relancez le diagnostic.',
    };
  }
}

export async function checkPaperclip(ctx: DoctorContext): Promise<Check> {
  const base = ctx.env.PAPERCLIP_API_URL?.trim();
  const apiKey = ctx.env.PAPERCLIP_API_KEY?.trim();
  const companyId = ctx.env.PAPERCLIP_COMPANY_ID?.trim();
  if (!base || !apiKey || !companyId) {
    return {
      id: 'paperclip', label: 'Paperclip (agents développeurs)', state: 'requise',
      detail: 'Paperclip n’est pas relié. Aucun agent externe ni tâche Paperclip n’est déclaré opérationnel.',
      todo: 'Installez Paperclip en mode privé, créez une clé Board pcp_board_… et renseignez PAPERCLIP_API_URL, PAPERCLIP_API_KEY et PAPERCLIP_COMPANY_ID dans .env.',
      url: 'https://docs.paperclip.ing/guides/getting-started/five-minute-path/',
    };
  }
  let url: URL;
  try { url = new URL(base); } catch {
    return { id: 'paperclip', label: 'Paperclip (agents développeurs)', state: 'erreur', detail: 'PAPERCLIP_API_URL n’est pas une URL valide.' };
  }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !(loopback && url.protocol === 'http:')) || url.username || url.password || url.search || url.hash) {
    return { id: 'paperclip', label: 'Paperclip (agents développeurs)', state: 'erreur', detail: 'Paperclip doit utiliser HTTPS, sauf en boucle locale privée.' };
  }
  const fetchImpl = ctx.fetch ?? fetch;
  try {
    const health = await fetchImpl(new URL('/api/health', url), { signal: AbortSignal.timeout(10000) });
    if (!health.ok) return { id: 'paperclip', label: 'Paperclip (agents développeurs)', state: 'erreur', detail: `Le contrôle de santé Paperclip a répondu ${health.status}.` };
    const response = await fetchImpl(new URL(`/api/companies/${encodeURIComponent(companyId)}`, url), {
      headers: { authorization: `Bearer ${apiKey}`, accept: 'application/json' },
      signal: AbortSignal.timeout(10000),
    });
    if (response.status === 401) return { id: 'paperclip', label: 'Paperclip (agents développeurs)', state: 'erreur', detail: 'Paperclip refuse la clé Board configurée.' };
    if (response.status === 403 || response.status === 404) return { id: 'paperclip', label: 'Paperclip (agents développeurs)', state: 'erreur', detail: 'La clé Board n’a pas accès à cette entreprise Paperclip.' };
    if (!response.ok) return { id: 'paperclip', label: 'Paperclip (agents développeurs)', state: 'erreur', detail: `La vérification de l’entreprise Paperclip a répondu ${response.status}.` };
    const body: unknown = await response.json();
    if (!body || typeof body !== 'object' || !('id' in body) || !('name' in body) || body.id !== companyId || typeof body.name !== 'string') {
      return { id: 'paperclip', label: 'Paperclip (agents développeurs)', state: 'erreur', detail: 'Paperclip a renvoyé une entreprise différente ou invalide.' };
    }
    return { id: 'paperclip', label: 'Paperclip (agents développeurs)', state: 'operationnelle', detail: `API et entreprise « ${body.name} » vérifiées. Les agents et tâches seront lus depuis Paperclip.` };
  } catch {
    return { id: 'paperclip', label: 'Paperclip (agents développeurs)', state: 'erreur', detail: 'Paperclip est injoignable. Vérifiez son URL et son état.' };
  }
}

/** Le navigateur du robot Mariages.net est-il installé sur cet ordinateur ? */
export async function checkRobotBrowser(): Promise<Check> {
  try {
    const { chromium } = await import('playwright');
    const { existsSync } = await import('node:fs');
    if (existsSync(chromium.executablePath())) {
      return {
        id: 'robot', label: 'Robot Mariages.net', state: 'en_attente',
        detail: 'Chromium est prêt ; la session Mariages.net doit être ouverte par le prestataire dans la fenêtre locale.',
        todo: 'Lancez « npm run connexions » et choisissez d’ouvrir Mariages.net pour préparer la session.',
      };
    }
    return { id: 'robot', label: 'Robot Mariages.net', state: 'action_manuelle', detail: 'Navigateur du robot absent.', todo: '« npm run demarrer » l’installe (une fois, environ 150 Mo), ou « npx playwright install chromium ».' };
  } catch {
    return { id: 'robot', label: 'Robot Mariages.net', state: 'erreur', detail: 'Playwright introuvable.', todo: 'Lancez « npm install ».' };
  }
}

// ── Bilan ───────────────────────────────────────────────────────────────────────────────────

export async function runDoctor(ctx: DoctorContext, extra: ((ctx: DoctorContext) => Promise<Check> | Check)[] = []): Promise<Check[]> {
  const ordered = [checkSecrets, checkBaseUrl, checkDatabase, checkBackups, checkAi, checkGoogle, checkTelegram, checkDiscord, checkTemporal, checkPaperclip, checkRobotBrowser, ...extra];
  const results: Check[] = [];
  // L'un après l'autre : certaines réparations (secrets) servent aux vérifications suivantes.
  for (const check of ordered) {
    try { results.push(await check(ctx)); } catch (error) {
      results.push({ id: check.name, label: check.name, state: 'erreur', detail: error instanceof Error ? error.message.slice(0, 200) : 'erreur inconnue' });
    }
  }
  return results;
}

export const STATE_LABEL: Record<ConnectionState, string> = {
  requise: 'Connexion requise',
  en_attente: 'Autorisation en attente',
  operationnelle: 'Opérationnelle',
  action_manuelle: 'Action manuelle',
  erreur: 'Erreur à corriger',
  facultative: 'Facultative',
};
