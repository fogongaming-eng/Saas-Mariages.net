import 'server-only';

import type { Client } from '@temporalio/client';

/**
 * Client Temporal, si un serveur répond (local : `npm run demarrer` le lance). Sinon `null` : l'application
 * exécute directement la même logique (repli), pour que tout reste utilisable sans Temporal.
 */
const g = globalThis as unknown as { __temporal?: Promise<Client | null>; __temporalAt?: number };

export async function temporalClient(): Promise<Client | null> {
  if (process.env.TEMPORAL_DISABLED === 'true') return null;
  // Nouvel essai au plus toutes les 30 secondes si le serveur n'était pas là.
  if (g.__temporal && (Date.now() - (g.__temporalAt ?? 0) < 30_000 || (await g.__temporal))) return g.__temporal;
  g.__temporalAt = Date.now();
  g.__temporal = (async () => {
    try {
      const { Client, Connection } = await import('@temporalio/client');
      const connection = await Connection.connect({ address: process.env.TEMPORAL_ADDRESS || 'localhost:7233', connectTimeout: '2s' });
      return new Client({ connection, namespace: process.env.TEMPORAL_NAMESPACE || 'default' });
    } catch {
      return null;
    }
  })();
  return g.__temporal;
}
