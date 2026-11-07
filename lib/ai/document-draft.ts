import 'server-only';

import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod/v4';
import { anthropicPaidEnabled } from '@/lib/ai/anthropic-policy';
import { localAiProvider } from '@/lib/ai/provider';
import { jsonFieldStreamer } from '@/lib/ai/stream-json';

const MODEL = process.env.ANTHROPIC_MODEL || 'claude-opus-5-5';

/** Sortie de l'IA pour un document : un seul champ texte, validé une fois la réponse complète. */
export const DocumentDraftSchema = z.object({
  text: z.string().trim().min(1).max(100_000),
});

export type DocumentDraftUsage = { provider: 'gemini' | 'xai' | 'ollama' | 'vllm' | 'anthropic'; model: string; inputTokens?: number; outputTokens?: number };
export type DocumentDraftResult =
  | { ok: true; text: string; usage?: DocumentDraftUsage }
  | { ok: false; reason: 'not_configured' | 'unavailable' | 'invalid' | 'refused' | 'stopped' };

export type DocumentPrompt = { system: string; user: string };

/**
 * Rédige un document en flux : `onText` reçoit le texte au fur et à mesure qu'il s'écrit (comme dans un assistant de
 * conversation), puis la réponse complète est validée (JSON + zod). IA locale (Ollama, vLLM) d'abord, Claude sinon.
 */
export async function streamDocumentDraft(prompt: DocumentPrompt, onText: (text: string) => void, signal?: AbortSignal): Promise<DocumentDraftResult> {
  const streamer = jsonFieldStreamer('text');
  const emit = (chunk: string) => {
    const text = streamer.push(chunk);
    if (text) onText(text);
  };
  const local = localAiProvider('drive');
  if (local) {
    const result = await local.stream({ system: prompt.system, user: prompt.user, onChunk: emit, maxTokens: 2500, signal });
    if (signal?.aborted) return { ok: false, reason: 'stopped' };
    if (!result.ok) return { ok: false, reason: result.reason };
    const parsed = DocumentDraftSchema.safeParse(result.data);
    if (!parsed.success) return { ok: false, reason: 'invalid' };
    return { ok: true, text: parsed.data.text, usage: { provider: local.name, model: local.model, ...result.usage } };
  }
  if (!anthropicPaidEnabled()) return { ok: false, reason: 'not_configured' };

  try {
    const stream = new Anthropic().beta.messages.stream({
      model: MODEL,
      max_tokens: 4000,
      output_config: { effort: 'medium', format: betaZodOutputFormat(DocumentDraftSchema) },
      system: prompt.system,
      messages: [{ role: 'user', content: prompt.user }],
    }, { signal });
    stream.on('text', (delta) => emit(delta));
    const message = await stream.finalMessage();
    const usage: DocumentDraftUsage = {
      provider: 'anthropic', model: message.model ?? MODEL,
      inputTokens: message.usage?.input_tokens, outputTokens: message.usage?.output_tokens,
    };
    if (message.stop_reason === 'refusal') return { ok: false, reason: 'refused' };
    const parsed = DocumentDraftSchema.safeParse(message.parsed_output);
    return parsed.success ? { ok: true, text: parsed.data.text, usage } : { ok: false, reason: 'invalid' };
  } catch (error) {
    if (signal?.aborted) return { ok: false, reason: 'stopped' };
    if (error instanceof Anthropic.AuthenticationError) return { ok: false, reason: 'not_configured' };
    if (error instanceof Anthropic.APIError) console.error('Claude rédaction document', error.status, error.name);
    else console.error('Claude rédaction document', 'erreur inattendue');
    return { ok: false, reason: 'unavailable' };
  }
}
