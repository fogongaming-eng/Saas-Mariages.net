import { cloudChatJson, cloudConfig, cloudStreamJson, type CloudPurpose } from './cloud';
import { ollamaChatJson, ollamaConfig, ollamaStreamJson } from './ollama';
import { vllmChatJson, vllmConfig, vllmStreamJson } from './vllm';

export type AiProviderName = 'gemini' | 'xai' | 'ollama' | 'vllm';
/** Ancien nom, gardé pour les appelants : ce n'est plus seulement l'IA locale. */
export type LocalProviderName = AiProviderName;

type ChatArgs = { system: string; user: string; timeoutMs?: number; maxTokens?: number; contextTokens?: number };
type StreamArgs = ChatArgs & { onChunk: (chunk: string) => void; signal?: AbortSignal };
export type AiChatResult =
  | { ok: true; data: unknown; usage?: { inputTokens: number; outputTokens: number } }
  | { ok: false; reason: 'not_configured' | 'unavailable' | 'invalid' };
export type AiProvider = {
  name: AiProviderName;
  model: string;
  chat(args: ChatArgs): Promise<AiChatResult>;
  stream(args: StreamArgs): Promise<AiChatResult>;
};

/**
 * L'IA des tâches de données (tri, extraction, préremplissage, tâches, rapports) : Gemini ou Grok quand leur clé est là
 * (grande capacité, payée à l'usage), sinon l'IA locale (Ollama, vLLM). `drive` choisit le modèle pour les longs documents.
 */
export function localAiProvider(purpose: CloudPurpose = 'data'): AiProvider | null {
  const cloud = cloudConfig(purpose);
  if (cloud) {
    return {
      name: cloud.name,
      model: cloud.model,
      chat: (args) => cloudChatJson({ system: args.system, user: args.user, timeoutMs: args.timeoutMs, maxTokens: args.maxTokens, purpose }),
      stream: (args) => cloudStreamJson({ system: args.system, user: args.user, onChunk: args.onChunk, maxTokens: args.maxTokens, timeoutMs: args.timeoutMs, signal: args.signal, purpose }),
    };
  }
  const ollama = ollamaConfig();
  if (ollama) {
    return { name: 'ollama', model: ollama.model, chat: (args) => ollamaChatJson(args), stream: (args) => ollamaStreamJson(args) };
  }
  const vllm = vllmConfig();
  if (vllm) {
    return { name: 'vllm', model: vllm.model, chat: (args) => vllmChatJson(args), stream: (args) => vllmStreamJson(args) };
  }
  return null;
}

/** Fournisseur lisible pour l'interface (page Paramètres > IA). */
export function aiProviderSummary(): { data: { label: string; model: string } | null; drive: { label: string; model: string } | null } {
  const label = (provider: AiProvider | null) => provider ? {
    label: ({ gemini: 'Gemini (Google)', xai: 'Grok (xAI)', ollama: 'Ollama (sur cet ordinateur)', vllm: 'vLLM (serveur local)' } as const)[provider.name],
    model: provider.model,
  } : null;
  return { data: label(localAiProvider('data')), drive: label(localAiProvider('drive')) };
}
