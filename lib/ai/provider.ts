import 'server-only';

// Fournisseur d'IA, au choix (le premier configuré est utilisé) :
// 1. Ollama : modèle local gratuit (OLLAMA_MODEL), pour travailler sur son ordinateur ;
// 2. Groq : hébergé, offre gratuite, contrat sans entraînement sur les données (GROQ_API_KEY) ;
// 3. OpenRouter : uniquement des hébergeurs qui ne conservent pas les données (OPENROUTER_API_KEY) ;
// 4. Claude : ANTHROPIC_API_KEY.
// Les messages des couples peuvent venir de Gmail : les règles Google (« Limited Use ») interdisent
// qu'un sous-traitant s'en serve pour entraîner ses modèles, d'où ces choix.
// Toutes les réponses demandées sont du JSON, validé ensuite par le code (jamais pris tel quel).

import Anthropic from '@anthropic-ai/sdk';
import { ollamaChatJson, ollamaConfig } from './ollama';

export type AiProvider = 'ollama' | 'groq' | 'openrouter' | 'claude';
export type AiJsonResult = { ok: true; data: unknown } | { ok: false; reason: 'not_configured' | 'unavailable' | 'invalid' };

export const GROQ_DEFAULT_MODEL = 'llama-3.3-70b-versatile';
// Modèle très peu coûteux (environ 0,0002 € par réponse) servi par des hébergeurs sans conservation.
// Les modèles « :free » d'OpenRouter sont souvent journalisés par leurs hébergeurs : refusés ici.
export const OPENROUTER_DEFAULT_MODEL = 'mistralai/mistral-small-3.2-24b-instruct';

export function aiProvider(env: Record<string, string | undefined> = process.env): AiProvider | null {
  if (env.OLLAMA_MODEL) return 'ollama';
  if (env.GROQ_API_KEY) return 'groq';
  if (env.OPENROUTER_API_KEY) return 'openrouter';
  if (env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN) return 'claude';
  return null;
}

/** Retire d'éventuelles balises ```json et lit le premier objet JSON de la réponse. */
export function parseJsonReply(content: string): unknown | null {
  const cleaned = content.replace(/```(?:json)?/gi, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start < 0 || end <= start) return null;
    try { return JSON.parse(cleaned.slice(start, end + 1)); } catch { return null; }
  }
}

type ChatEndpoint = { name: string; url: string; key: string; model: string; headers?: Record<string, string>; extra?: Record<string, unknown> };

/** Requête au format OpenAI (Groq, OpenRouter) en mode JSON. */
async function chatJson(endpoint: ChatEndpoint, system: string, user: string, maxTokens: number): Promise<AiJsonResult> {
  try {
    const response = await fetch(endpoint.url, {
      method: 'POST',
      headers: { authorization: `Bearer ${endpoint.key}`, 'content-type': 'application/json', ...endpoint.headers },
      body: JSON.stringify({
        model: endpoint.model,
        temperature: 0.4,
        max_tokens: maxTokens,
        response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
        ...endpoint.extra,
      }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) {
      const hint = response.status === 429 ? ' (limite atteinte : réessayer plus tard)'
        : response.status === 402 ? ' (crédit épuisé)'
        : response.status === 404 ? ' (modèle introuvable ou aucun hébergeur sans conservation des données)'
        : response.status === 401 ? ' (clé refusée)' : '';
      console.error(`${endpoint.name} ${response.status}${hint}`);
      return { ok: false, reason: 'unavailable' };
    }
    const data = (await response.json()) as { choices?: { message?: { content?: string } }[] };
    const parsed = parseJsonReply(data.choices?.[0]?.message?.content ?? '');
    return parsed === null ? { ok: false, reason: 'invalid' } : { ok: true, data: parsed };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

const groq = (): ChatEndpoint => ({
  name: 'Groq',
  url: 'https://api.groq.com/openai/v1/chat/completions',
  key: process.env.GROQ_API_KEY ?? '',
  model: process.env.GROQ_MODEL || GROQ_DEFAULT_MODEL,
});

const openRouter = (): ChatEndpoint => ({
  name: 'OpenRouter',
  url: 'https://openrouter.ai/api/v1/chat/completions',
  key: process.env.OPENROUTER_API_KEY ?? '',
  model: process.env.OPENROUTER_MODEL || OPENROUTER_DEFAULT_MODEL,
  headers: { 'HTTP-Referer': process.env.BASE_URL || 'https://aumatly.fr', 'X-Title': 'Aumatly' },
  // Seulement des hébergeurs qui ne stockent pas les requêtes et ne s'en servent pas pour entraîner.
  extra: { provider: { data_collection: 'deny' } },
});

async function claudeJson(system: string, user: string, maxTokens: number): Promise<AiJsonResult> {
  try {
    const client = new Anthropic();
    const response = await client.messages.create({
      model: process.env.ANTHROPIC_MODEL || 'claude-opus-5-5',
      max_tokens: maxTokens,
      system,
      messages: [{ role: 'user', content: user }],
    });
    const text = response.content.map((block) => (block.type === 'text' ? block.text : '')).join('');
    const parsed = parseJsonReply(text);
    return parsed === null ? { ok: false, reason: 'invalid' } : { ok: true, data: parsed };
  } catch (error) {
    if (error instanceof Anthropic.APIError) console.error('Claude API', error.status);
    return { ok: false, reason: 'unavailable' };
  }
}

/** Demande une réponse JSON au fournisseur configuré. Ne lève jamais. */
export async function aiJson(args: { system: string; user: string; maxTokens?: number }): Promise<AiJsonResult> {
  const provider = aiProvider();
  const maxTokens = args.maxTokens ?? 1200;
  if (provider === 'ollama' && ollamaConfig()) return ollamaChatJson({ system: args.system, user: args.user });
  if (provider === 'groq') return chatJson(groq(), args.system, args.user, maxTokens);
  if (provider === 'openrouter') return chatJson(openRouter(), args.system, args.user, maxTokens);
  if (provider === 'claude') return claudeJson(args.system, args.user, maxTokens);
  return { ok: false, reason: 'not_configured' };
}
