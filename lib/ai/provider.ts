import { ollamaChatJson, ollamaConfig, ollamaStreamJson } from './ollama';
import { vllmChatJson, vllmConfig, vllmStreamJson } from './vllm';

export type LocalProviderName = 'ollama' | 'vllm';

export function localAiProvider() {
  const ollama = ollamaConfig();
  if (ollama) {
    return { name: 'ollama' as const, model: ollama.model, chat: ollamaChatJson, stream: ollamaStreamJson };
  }
  const vllm = vllmConfig();
  if (vllm) {
    return { name: 'vllm' as const, model: vllm.model, chat: vllmChatJson, stream: (args: Parameters<typeof vllmStreamJson>[0]) => vllmStreamJson(args) };
  }
  return null;
}
