export type OllamaConfig = { baseUrl: string; model: string };

export function ollamaConfig(): OllamaConfig | null {
  const model = process.env.OLLAMA_MODEL;
  if (!model) return null;
  const baseUrl = process.env.OLLAMA_URL || 'http://localhost:11434';
  return { baseUrl, model };
}

export type OllamaUsage = { inputTokens: number; outputTokens: number };

export async function ollamaChatJson(args: { system: string; user: string; timeoutMs?: number }): Promise<{ ok: true; data: unknown; usage?: OllamaUsage } | { ok: false; reason: 'not_configured' | 'unavailable' | 'invalid' }> {
  const config = ollamaConfig();
  if (!config) return { ok: false, reason: 'not_configured' };

  const { baseUrl, model } = config;
  const url = `${baseUrl}/api/chat`;
  const user = model.toLowerCase().startsWith('qwen3') ? `${args.user}\n/no_think` : args.user;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), args.timeoutMs || 90000);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        stream: false,
        format: 'json',
        ...(model.toLowerCase().startsWith('qwen3') ? { think: false } : {}),
        keep_alive: '30m',
        options: { temperature: 0.4, num_predict: 700, num_ctx: 4096 },
        messages: [{ role: 'system', content: args.system }, { role: 'user', content: user }]
      }),
      signal: controller.signal
    });

    if (!response.ok) return { ok: false, reason: 'unavailable' };

    const envelope = (await response.json()) as { message?: { content?: unknown }; prompt_eval_count?: number; eval_count?: number };
    const content = envelope?.message?.content;
    if (typeof content !== 'string') return { ok: false, reason: 'invalid' };
    try {
      const data = JSON.parse(content.replace(/```(?:json)?/gi, '').trim());
      // Jetons consommés, quand Ollama les renvoie : tracés par le plan de contrôle.
      const usage = typeof envelope.eval_count === 'number'
        ? { inputTokens: envelope.prompt_eval_count ?? 0, outputTokens: envelope.eval_count }
        : undefined;
      return usage ? { ok: true, data, usage } : { ok: true, data };
    } catch {
      return { ok: false, reason: 'invalid' };
    }
  } catch (error) {
    return { ok: false, reason: 'unavailable' };
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function ollamaAvailable(): Promise<boolean> {
  const config = ollamaConfig();
  if (!config) return false;

  const { baseUrl } = config;
  const url = `${baseUrl}/api/tags`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 2000);

  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) return false;

    const json = (await response.json()) as { models?: { name?: string; model?: string }[] };
    const wanted = config.model;
    return (json.models ?? []).some((entry) => {
      const name = entry.name ?? entry.model ?? '';
      return wanted.includes(':') ? name === wanted : name === wanted || name.startsWith(`${wanted}:`);
    });
  } catch (error) {
    return false;
  } finally {
    clearTimeout(timeoutId);
  }
}
