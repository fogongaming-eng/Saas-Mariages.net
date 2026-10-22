import 'server-only';

import { createHash } from 'node:crypto';
import Anthropic from '@anthropic-ai/sdk';
import { db } from '@/lib/db/drizzle';
import { drizzleControlStore } from '@/lib/control/store';
import { runAgent } from '@/lib/control/runner';
import { localAiProvider } from '@/lib/ai/provider';
import { anthropicPaidEnabled } from '@/lib/ai/anthropic-policy';
import { aiConfigured } from '@/lib/ai/draft';
import { AiTriageSchema, TRIAGE_PROMPT, triagePromptInput, type AiClassifier } from '@/lib/mailbox/triage';
import type { z } from 'zod';

type Answer = z.infer<typeof AiTriageSchema> | null;

const MODEL = process.env.ANTHROPIC_TRIAGE_MODEL || process.env.ANTHROPIC_MODEL || 'claude-haiku-5-5';

/**
 * Classement par l'IA, tracé et plafonné par runAgent (agent « tri »). Une clé d'idempotence par e-mail :
 * un même message n'est jamais soumis deux fois. Arrêt d'urgence ou plafond atteint = pas de réponse (« autre »).
 */
export function triageClassifier(teamId: number): AiClassifier | null {
  if (!aiConfigured()) return null;
  return async (email) => {
    const key = createHash('sha256').update(`${email.from}|${email.subject}|${(email.text ?? '').slice(0, 2000)}`).digest('hex').slice(0, 40);
    const result = await runAgent<Answer>(drizzleControlStore(db as never), {
      agent: 'tri', teamId, trigger: 'gmail.tri', idempotencyKey: `tri:${key}`,
      summarize: (value: Answer) => ({ categorie: value?.categorie ?? null }),
    }, async (ctx) => {
      const input = triagePromptInput(email);
      const localProvider = localAiProvider();
      if (localProvider) {
        const answer = await ctx.llm('classer', { input }, () => localProvider.chat({ system: TRIAGE_PROMPT, user: input, timeoutMs: 60_000 }),
          (r) => ({ provider: localProvider.name, model: localProvider.model, ...(r.ok && r.usage ? r.usage : {}) }));
        const parsed = answer.ok ? AiTriageSchema.safeParse(answer.data) : null;
        await ctx.decision('validation', { valide: Boolean(parsed?.success) });
        return parsed?.success ? parsed.data : null;
      }
      if (!anthropicPaidEnabled()) return null;
      const client = new Anthropic();
      const response = await ctx.llm('classer', { input }, () => client.messages.create({
        model: MODEL, max_tokens: 200, system: TRIAGE_PROMPT, messages: [{ role: 'user', content: input }],
      }), (r) => ({ provider: 'anthropic', model: r.model, inputTokens: r.usage.input_tokens, outputTokens: r.usage.output_tokens }));
      const text = response.content.map((block) => (block.type === 'text' ? block.text : '')).join('');
      let data: unknown = null;
      try { data = JSON.parse(text.replace(/```(?:json)?/gi, '').trim()); } catch { /* réponse non JSON */ }
      const parsed = AiTriageSchema.safeParse(data);
      await ctx.decision('validation', { valide: parsed.success });
      return parsed.success ? parsed.data : null;
    });
    return result.status === 'succeeded' ? result.value : null;
  };
}
