import 'server-only';

import type { Client } from '@temporalio/client';
import { temporalConnectionOptions, temporalIsRequired, temporalNamespace } from '@/temporal/connection';

/**
 * Client Temporal, si un serveur répond (local : `npm run demarrer` le lance). Sinon `null` : l'application
 * exécute directement la même logique (repli), pour que tout reste utilisable sans Temporal.
 */
const g = globalThis as unknown as { __temporal?: Promise<Client | null>; __temporalAt?: number };

export async function temporalClient(): Promise<Client | null> {
  const required = temporalIsRequired();
  if (process.env.TEMPORAL_DISABLED === 'true') {
    if (required) throw new Error('Temporal est obligatoire mais TEMPORAL_DISABLED=true.');
    return null;
  }
  if (required && !process.env.POSTGRES_URL) {
    throw new Error('Temporal est obligatoire mais POSTGRES_URL est absent : PGlite ne peut pas être partagé avec le worker.');
  }
  if (g.__temporal && Date.now() - (g.__temporalAt ?? 0) < 30_000) return g.__temporal;

  // Toutes les 30 secondes au plus : la connexion existante est revérifiée et réutilisée. Une nouvelle connexion
  // n'est ouverte que si l'ancienne ne répond plus (elle est alors fermée) : pas de connexions qui s'accumulent.
  const previous = g.__temporal;
  g.__temporalAt = Date.now();
  g.__temporal = (async () => {
    const existing = await previous?.catch(() => null);
    if (existing) {
      try {
        await existing.workflow.count();
        return existing;
      } catch {
        await existing.connection.close().catch(() => undefined);
      }
    }
    let connection: import('@temporalio/client').Connection | undefined;
    try {
      const { Client, Connection } = await import('@temporalio/client');
      connection = await Connection.connect(temporalConnectionOptions());
      const client = new Client({ connection, namespace: temporalNamespace() });
      await client.workflow.count();
      return client;
    } catch (error) {
      await connection?.close().catch(() => undefined);
      const message = error instanceof Error ? error.message : String(error);
      if (required) throw new Error(`Temporal est obligatoire mais indisponible : ${message}`);
      return null;
    }
  })();
  return g.__temporal;
}
