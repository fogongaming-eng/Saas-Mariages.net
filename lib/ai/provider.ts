import { ollamaChatJson, ollamaConfig } from './ollama';
import { vllmChatJson, vllmConfig } from './vllm';

export type LocalProviderName = 'ollama' | 'vllm';

export function localAiProvider() {
  const ollama = ollamaConfig();
  if (ollama) {
    return { name: 'ollama' as const, model: ollama.model, chat: ollamaChatJson };
  }
  const vllm = vllmConfig();
  if (vllm) {
    return { name: 'vllm' as const, model: vllm.model, chat: vllmChatJson };
  }
  return null;
}
