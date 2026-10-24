import 'server-only';

// Fournisseur d'IA, au choix (le premier configuré est utilisé) :
// 1. Ollama : modèle local gratuit (OLLAMA_MODEL), pour travailler sur son ordinateur ;
// 2. OpenRouter : modèles hébergés, dont des gratuits (OPENROUTER_API_KEY, OPENROUTER_MODEL) ;
// 3. Claude : ANTHROPIC_API_KEY.
// Toutes les réponses demandées sont du JSON, validé ensuite par le code (jamais pris tel quel).

import Anthropic from '@anthropic-ai/sdk';
import { ollamaChatJson, ollamaConfig } from './ollama';

export type AiProvider = 'ollama' | 'openrouter' | 'claude';
export type AiJsonResult = { ok: true; data: unknown } | { ok: false; reason: 'not_configured' | 'unavailable' | 'invalid' };

export const OPENROUTER_DEFAULT_MODEL = 'meta-llama/llama-3.3-70b-instruct:free';

export function aiProvider(env: Record<string, string | undefined> = process.env): AiProvider | null {
  if (env.OLLAMA_MODEL) return 'ollama';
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

async function openRouterJson(system: string, user: string, maxTokens: number): Promise<AiJsonResult> {
  try {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
        'content-type': 'application/json',
        'HTTP-Referer': process.env.BASE_URL || 'https://aumatly.fr',
        'X-Title': 'Aumatly',
      },
      body: JSON.stringify({
        model: process.env.OPENROUTER_MODEL || OPENROUTER_DEFAULT_MODEL,
        temperature: 0.4,
        max_tokens: maxTokens,
        response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) {
      console.error('OpenRouter', response.status);
      return { ok: false, reason: 'unavailable' };
    }
    const data = (await response.json()) as { choices?: { message?: { content?: string } }[] };
    const parsed = parseJsonReply(data.choices?.[0]?.message?.content ?? '');
    return parsed === null ? { ok: false, reason: 'invalid' } : { ok: true, data: parsed };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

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
  if (provider === 'openrouter') return openRouterJson(args.system, args.user, maxTokens);
  if (provider === 'claude') return claudeJson(args.system, args.user, maxTokens);
  return { ok: false, reason: 'not_configured' };
}
