export type VllmConfig = { baseUrl: string; model: string; apiKey?: string };
export type VllmUsage = { inputTokens: number; outputTokens: number };
export type VllmResult =
  | { ok: true; data: unknown; usage?: VllmUsage }
  | { ok: false; reason: 'not_configured' | 'unavailable' | 'invalid' };

export function vllmConfig(env: Record<string, string | undefined> = process.env): VllmConfig | null {
  const model = env.VLLM_MODEL;
  if (!model) return null;
  const apiKey = env.VLLM_API_KEY;
  return {
    baseUrl: (env.VLLM_BASE_URL || 'http://localhost:8000').replace(/\/$/, ''),
    model,
    ...(apiKey ? { apiKey } : {}),
  };
}

export async function vllmChatJson(
  args: { system: string; user: string; timeoutMs?: number },
  fetchFn: typeof fetch = fetch,
  env: Record<string, string | undefined> = process.env,
): Promise<VllmResult> {
  const config = vllmConfig(env);
  if (!config) return { ok: false, reason: 'not_configured' };

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;

  try {
    const response = await fetchFn(`${config.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: config.model,
        temperature: 0.4,
        max_tokens: 700,
        response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: args.system }, { role: 'user', content: args.user }],
      }),
      signal: AbortSignal.timeout(args.timeoutMs ?? 90_000),
    });
    if (!response.ok) return { ok: false, reason: 'unavailable' };

    const envelope = await response.json() as {
      choices?: { message?: { content?: unknown } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const content = envelope.choices?.[0]?.message?.content;
    if (typeof content !== 'string') return { ok: false, reason: 'invalid' };

    try {
      const data = JSON.parse(content.replace(/```(?:json)?/gi, '').trim());
      const usage = typeof envelope.usage?.prompt_tokens === 'number' && typeof envelope.usage.completion_tokens === 'number'
        ? { inputTokens: envelope.usage.prompt_tokens, outputTokens: envelope.usage.completion_tokens }
        : undefined;
      return usage ? { ok: true, data, usage } : { ok: true, data };
    } catch {
      return { ok: false, reason: 'invalid' };
    }
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

export async function vllmAvailable(
  fetchFn: typeof fetch = fetch,
  env: Record<string, string | undefined> = process.env,
): Promise<boolean> {
  const config = vllmConfig(env);
  if (!config) return false;

  const headers: Record<string, string> = {};
  if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;
  try {
    const response = await fetchFn(`${config.baseUrl}/v1/models`, {
      headers,
      signal: AbortSignal.timeout(2_000),
    });
    if (!response.ok) return false;
    const body = await response.json() as { data?: { id?: string }[] };
    return (body.data ?? []).some((model) => model.id === config.model);
  } catch {
    return false;
  }
}
