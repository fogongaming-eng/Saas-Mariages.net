// IA en ligne pour les tâches de données (tri, extraction, préremplissage, tâches, Drive) : Gemini de Google en priorité,
// Grok de xAI en option. Les deux parlent l'API compatible OpenAI ; la clé est celle du prestataire (fichier .env), jamais
// affichée. Payé à l'usage, sans abonnement : chaque appel passe par runAgent, qui le trace et le plafonne.

export type CloudName = 'gemini' | 'xai';
export type CloudPurpose = 'data' | 'drive';
export type CloudConfig = { name: CloudName; label: string; baseUrl: string; apiKey: string; model: string };
export type CloudUsage = { inputTokens: number; outputTokens: number };
export type CloudResult =
  | { ok: true; data: unknown; usage?: CloudUsage }
  | { ok: false; reason: 'not_configured' | 'unavailable' | 'invalid' };

type Env = Record<string, string | undefined>;

/**
 * Modèles par défaut : un modèle léger et sans date d'arrêt pour les données ; un cran au-dessus pour lire de longs
 * documents du Drive. (Les modèles 2.5 ne sont plus ouverts aux nouvelles clés depuis l'automne 2026.)
 */
export const DEFAULT_MODELS: Record<CloudName, Record<CloudPurpose, string>> = {
  gemini: { data: 'gemini-3.5-flash-lite', drive: 'gemini-3.8-flash' },
  xai: { data: 'grok-4-1-fast-non-reasoning', drive: 'grok-4-1-fast-reasoning' },
};

/** Gemini si sa clé est là, sinon Grok, sinon rien (l'IA locale ou les brouillons de secours prennent le relais). */
export function cloudConfig(purpose: CloudPurpose = 'data', env: Env = process.env): CloudConfig | null {
  const gemini = env.GEMINI_API_KEY?.trim();
  if (gemini) {
    const model = (purpose === 'drive' ? env.GEMINI_DRIVE_MODEL : env.GEMINI_MODEL)?.trim() || DEFAULT_MODELS.gemini[purpose];
    return { name: 'gemini', label: 'Gemini (Google)', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', apiKey: gemini, model };
  }
  const xai = env.XAI_API_KEY?.trim();
  if (xai) {
    const model = (purpose === 'drive' ? env.XAI_DRIVE_MODEL : env.XAI_MODEL)?.trim() || DEFAULT_MODELS.xai[purpose];
    return { name: 'xai', label: 'Grok (xAI)', baseUrl: 'https://api.x.ai/v1', apiKey: xai, model };
  }
  return null;
}

/** Prix publics par million de jetons, en centimes USD (surcharge possible par l'environnement). */
export function cloudPriceCents(name: CloudName, model: string, env: Env = process.env): { input: number; output: number } {
  const prefix = name === 'gemini' ? 'GEMINI' : 'XAI';
  const input = Number(env[`${prefix}_PRICE_INPUT_CENTS_PER_MTOK`]);
  const output = Number(env[`${prefix}_PRICE_OUTPUT_CENTS_PER_MTOK`]);
  if (Number.isFinite(input) && Number.isFinite(output) && input > 0 && output > 0) return { input, output };
  if (name === 'gemini') {
    // Tarifs publics de Google (novembre 2026), en centimes par million de jetons lus / écrits.
    if (/2\.5-flash-lite/.test(model)) return { input: 10, output: 40 };
    if (/3\.1-flash-lite/.test(model)) return { input: 25, output: 150 };
    if (/flash-lite/.test(model)) return { input: 30, output: 250 };
    if (/3\.8-flash/.test(model)) return Date.now() < Date.UTC(2027, 0, 1) ? { input: 75, output: 375 } : { input: 150, output: 750 };
    if (/flash/.test(model)) return { input: 75, output: 375 };
    return { input: 125, output: 1000 };
  }
  return /fast/.test(model) ? { input: 20, output: 50 } : { input: 125, output: 250 };
}

const parseJson = (content: string) => JSON.parse(content.replace(/```(?:json)?/gi, '').trim());

async function post(config: CloudConfig, body: Record<string, unknown>, fetchFn: typeof fetch, signal: AbortSignal) {
  const send = (payload: Record<string, unknown>) => fetchFn(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}` },
    body: JSON.stringify(payload),
    signal,
  });
  const response = await send(body);
  // Un modèle qui refuse le mode JSON forcé : même demande sans lui (la consigne exige déjà du JSON).
  if (response.status === 400 && body.response_format) {
    const { response_format: _ignored, ...rest } = body;
    return send(rest);
  }
  return response;
}

/** Réponse JSON complète (sortie validée ensuite par zod chez l'appelant). */
export async function cloudChatJson(
  args: { system: string; user: string; timeoutMs?: number; maxTokens?: number; purpose?: CloudPurpose },
  fetchFn: typeof fetch = fetch,
  env: Env = process.env,
): Promise<CloudResult> {
  const config = cloudConfig(args.purpose ?? 'data', env);
  if (!config) return { ok: false, reason: 'not_configured' };
  try {
    const response = await post(config, {
      model: config.model,
      temperature: 0.3,
      max_tokens: args.maxTokens ?? 1200,
      response_format: { type: 'json_object' },
      messages: [{ role: 'system', content: args.system }, { role: 'user', content: args.user }],
    }, fetchFn, AbortSignal.timeout(args.timeoutMs ?? 90_000));
    if (!response.ok) return { ok: false, reason: 'unavailable' };
    const envelope = await response.json() as { choices?: { message?: { content?: unknown } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } };
    const content = envelope.choices?.[0]?.message?.content;
    if (typeof content !== 'string') return { ok: false, reason: 'invalid' };
    let data: unknown;
    try { data = parseJson(content); } catch { return { ok: false, reason: 'invalid' }; }
    const usage = typeof envelope.usage?.prompt_tokens === 'number' && typeof envelope.usage.completion_tokens === 'number'
      ? { inputTokens: envelope.usage.prompt_tokens, outputTokens: envelope.usage.completion_tokens }
      : undefined;
    return usage ? { ok: true, data, usage } : { ok: true, data };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

/** Même chose en flux : `onChunk` reçoit chaque fragment du JSON au fil de l'écriture. */
export async function cloudStreamJson(
  args: { system: string; user: string; onChunk: (chunk: string) => void; maxTokens?: number; timeoutMs?: number; signal?: AbortSignal; purpose?: CloudPurpose },
  fetchFn: typeof fetch = fetch,
  env: Env = process.env,
): Promise<CloudResult> {
  const config = cloudConfig(args.purpose ?? 'drive', env);
  if (!config) return { ok: false, reason: 'not_configured' };
  const signals = [AbortSignal.timeout(args.timeoutMs ?? 240_000), ...(args.signal ? [args.signal] : [])];
  try {
    const response = await post(config, {
      model: config.model,
      temperature: 0.4,
      max_tokens: args.maxTokens ?? 2500,
      stream: true,
      stream_options: { include_usage: true },
      response_format: { type: 'json_object' },
      messages: [{ role: 'system', content: args.system }, { role: 'user', content: args.user }],
    }, fetchFn, AbortSignal.any(signals));
    if (!response.ok || !response.body) return { ok: false, reason: 'unavailable' };
    const { streamLines } = await import('./ollama');
    let content = '';
    let usage: CloudUsage | undefined;
    for await (const line of streamLines(response.body)) {
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') break;
      let event: { choices?: { delta?: { content?: unknown } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } };
      try { event = JSON.parse(data); } catch { continue; }
      const piece = event.choices?.[0]?.delta?.content;
      if (typeof piece === 'string' && piece) {
        content += piece;
        args.onChunk(piece);
      }
      if (typeof event.usage?.prompt_tokens === 'number' && typeof event.usage.completion_tokens === 'number') {
        usage = { inputTokens: event.usage.prompt_tokens, outputTokens: event.usage.completion_tokens };
      }
    }
    try {
      const parsed = parseJson(content);
      return usage ? { ok: true, data: parsed, usage } : { ok: true, data: parsed };
    } catch {
      return { ok: false, reason: 'invalid' };
    }
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

/**
 * Vérification réelle de la clé (liste des modèles chez le fournisseur), pour la page Paramètres > IA : la clé doit être
 * acceptée, et le modèle utilisé doit figurer dans la liste quand le fournisseur en donne une.
 */
export async function cloudCheck(fetchFn: typeof fetch = fetch, env: Env = process.env): Promise<'operationnelle' | 'cle_refusee' | 'modele_absent' | 'injoignable' | 'absente'> {
  const config = cloudConfig('data', env);
  if (!config) return 'absente';
  try {
    const response = await fetchFn(`${config.baseUrl}/models`, { headers: { Authorization: `Bearer ${config.apiKey}` }, signal: AbortSignal.timeout(5_000) });
    if (response.status === 401 || response.status === 403 || response.status === 400) return 'cle_refusee';
    if (!response.ok) return 'injoignable';
    const body = await response.json().catch(() => null) as { data?: { id?: unknown }[] } | null;
    const ids = (body?.data ?? []).map((entry) => String(entry.id ?? '').replace(/^models\//, ''));
    return ids.length && !ids.includes(config.model) ? 'modele_absent' : 'operationnelle';
  } catch {
    return 'injoignable';
  }
}
