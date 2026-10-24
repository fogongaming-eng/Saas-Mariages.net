import 'server-only';

// Envoi direct des événements aux destinations du prestataire (Telegram, Discord, WhatsApp, ntfy…),
// depuis le serveur : aucun logiciel à laisser ouvert. Mêmes adaptateurs que le connecteur autonome.
// Ne lève jamais : chaque destination renvoie son propre résultat.

import { ADAPTERS } from '@/connector/adapters/index.mjs';

export type DispatchResult = { id: number; kind: string; ok: boolean; error?: string };
type Destination = { id: number; kind: string; config: Record<string, string> };

export async function dispatchEvent(event: Record<string, unknown> & { destinations: Destination[] }): Promise<DispatchResult[]> {
  return Promise.all(event.destinations.map(async (destination): Promise<DispatchResult> => {
    const adapter = ADAPTERS.find((item: { kind: string }) => item.kind === destination.kind);
    if (!adapter) return { id: destination.id, kind: destination.kind, ok: false, error: 'Type de destination inconnu' };
    try {
      const result = (await adapter.send(event, destination.config)) as { ok: boolean; error?: string };
      return { id: destination.id, kind: destination.kind, ok: Boolean(result?.ok), error: result?.error };
    } catch (error) {
      return { id: destination.id, kind: destination.kind, ok: false, error: error instanceof Error ? error.message : 'Échec de l’envoi' };
    }
  }));
}
