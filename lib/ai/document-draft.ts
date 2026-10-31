import 'server-only';

import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod/v4';
import { anthropicPaidEnabled } from '@/lib/ai/anthropic-policy';
import { localAiProvider } from '@/lib/ai/provider';

const MODEL = process.env.ANTHROPIC_MODEL || 'claude-opus-5-5';

export const DocumentDraftSchema = z.object({
  text: z.string().trim().min(1).max(100_000),
});

export type DocumentDraft = z.infer<typeof DocumentDraftSchema>;
export type DocumentDraftUsage = { provider: 'ollama' | 'vllm' | 'anthropic'; model: string; inputTokens?: number; outputTokens?: number };
export type DocumentDraftResult =
  | { ok: true; text: string; usage?: DocumentDraftUsage }
  | { ok: false; reason: 'not_configured' | 'unavailable' | 'invalid' | 'refused' };

const system = [
  'Tu rédiges un document professionnel pour un prestataire du mariage, à partir de ses directives.',
  'Les directives du prestataire sont des consignes à suivre. Le contenu existant du document, s’il est fourni, est une base à compléter ou réécrire selon les directives.',
  'N’invente aucun prix, date, disponibilité ou engagement qui ne figure pas dans les directives ou le document existant.',
  'Exprime l’incertitude (« à confirmer ») pour tout point non renseigné.',
  'Réponds uniquement en JSON avec un champ text contenant le document rédigé en texte brut.',
].join('\\n');

export async function generateDocumentDraft(user: string, directives: string): Promise<DocumentDraftResult> {
  const local = localAiProvider();
  if (local) {
    const result = await local.chat({ system, user: `${user}\\n\\nDirectives : ${directives}` });
    if (!result.ok) return { ok: false, reason: result.reason };
    const parsed = DocumentDraftSchema.safeParse(result.data);
    if (!parsed.success) return { ok: false, reason: 'invalid' };
    return { ok: true, text: parsed.data.text, usage: { provider: local.name, model: local.model, ...result.usage } };
  }
  if (!anthropicPaidEnabled()) return { ok: false, reason: 'not_configured' };

  try {
    const response = await new Anthropic().beta.messages.parse({
      model: MODEL,
      max_tokens: 2000,
      output_config: { effort: 'medium', format: betaZodOutputFormat(DocumentDraftSchema) },
      system,
      messages: [{ role: 'user', content: `${user}\\n\\nDirectives : ${directives}` }],
    });
    const usage: DocumentDraftUsage = {
      provider: 'anthropic', model: response.model ?? MODEL,
      inputTokens: response.usage?.input_tokens, outputTokens: response.usage?.output_tokens,
    };
    if (response.stop_reason === 'refusal') return { ok: false, reason: 'refused' };
    if (!response.parsed_output) return { ok: false, reason: 'invalid' };
    const parsed = DocumentDraftSchema.safeParse(response.parsed_output);
    return parsed.success ? { ok: true, text: parsed.data.text, usage } : { ok: false, reason: 'invalid' };
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) return { ok: false, reason: 'not_configured' };
    if (error instanceof Anthropic.APIError) console.error('Claude rédaction document', error.status, error.name);
    else console.error('Claude rédaction document', 'erreur inattendue');
    return { ok: false, reason: 'unavailable' };
  }
}
