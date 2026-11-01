export type OllamaConfig = { baseUrl: string; model: string };

export function ollamaConfig(): OllamaConfig | null {
  const model = process.env.OLLAMA_MODEL;
  if (!model) return null;
  const baseUrl = process.env.OLLAMA_URL || 'http://localhost:11434';
  return { baseUrl, model };
}

export type OllamaUsage = { inputTokens: number; outputTokens: number };

export async function ollamaChatJson(args: { system: string; user: string; timeoutMs?: number; maxTokens?: number; contextTokens?: number }): Promise<{ ok: true; data: unknown; usage?: OllamaUsage } | { ok: false; reason: 'not_configured' | 'unavailable' | 'invalid' }> {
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
        options: { temperature: 0.4, num_predict: args.maxTokens ?? 700, num_ctx: args.contextTokens ?? 4096 },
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

/** Lignes d'un flux de réponse (NDJSON ou SSE) au fil de leur arrivée. */
export async function* streamLines(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      pending += decoder.decode(value, { stream: true });
      let newline = pending.indexOf('\n');
      while (newline >= 0) {
        const line = pending.slice(0, newline).trim();
        pending = pending.slice(newline + 1);
        if (line) yield line;
        newline = pending.indexOf('\n');
      }
    }
    pending += decoder.decode();
    if (pending.trim()) yield pending.trim();
  } finally {
    reader.releaseLock();
  }
}

export type StreamJsonResult = { ok: true; data: unknown; usage?: OllamaUsage } | { ok: false; reason: 'not_configured' | 'unavailable' | 'invalid' };

/**
 * Comme `ollamaChatJson`, mais la réponse arrive morceau par morceau : `onChunk` reçoit chaque fragment du JSON écrit
 * par le modèle (pour afficher le texte pendant qu'il s'écrit). Longueur de sortie et contexte réglables : un document
 * est plus long qu'une réponse à un couple.
 */
export async function ollamaStreamJson(args: {
  system: string; user: string; onChunk: (chunk: string) => void; maxTokens?: number; contextTokens?: number; timeoutMs?: number; signal?: AbortSignal;
}): Promise<StreamJsonResult> {
  const config = ollamaConfig();
  if (!config) return { ok: false, reason: 'not_configured' };
  const { baseUrl, model } = config;
  const qwen3 = model.toLowerCase().startsWith('qwen3');
  const signals = [AbortSignal.timeout(args.timeoutMs ?? 240_000), ...(args.signal ? [args.signal] : [])];
  try {
    const response = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        stream: true,
        format: 'json',
        ...(qwen3 ? { think: false } : {}),
        keep_alive: '30m',
        options: { temperature: 0.4, num_predict: args.maxTokens ?? 2500, num_ctx: args.contextTokens ?? 8192 },
        messages: [{ role: 'system', content: args.system }, { role: 'user', content: qwen3 ? `${args.user}\n/no_think` : args.user }],
      }),
      signal: AbortSignal.any(signals),
    });
    if (!response.ok || !response.body) return { ok: false, reason: 'unavailable' };
    let content = '';
    let usage: OllamaUsage | undefined;
    for await (const line of streamLines(response.body)) {
      let piece: { message?: { content?: unknown }; done?: boolean; prompt_eval_count?: number; eval_count?: number; error?: unknown };
      try { piece = JSON.parse(line); } catch { continue; }
      if (piece.error) return { ok: false, reason: 'unavailable' };
      if (typeof piece.message?.content === 'string' && piece.message.content) {
        content += piece.message.content;
        args.onChunk(piece.message.content);
      }
      if (piece.done && typeof piece.eval_count === 'number') usage = { inputTokens: piece.prompt_eval_count ?? 0, outputTokens: piece.eval_count };
    }
    try {
      const data = JSON.parse(content.replace(/```(?:json)?/gi, '').trim());
      return usage ? { ok: true, data, usage } : { ok: true, data };
    } catch {
      return { ok: false, reason: 'invalid' };
    }
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}
