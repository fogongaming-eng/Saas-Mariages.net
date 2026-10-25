import 'server-only';

// Erreurs serveur regroupées par empreinte, pour que l'équipe produit les voie et les corrige.
// Aucun contenu de requête n'est gardé, et le message est nettoyé de toute donnée personnelle.

import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { errorEvents } from '@/lib/db/schema';

/** Retire adresses e-mail, numéros, jetons et paramètres de requête SQL d'un message d'erreur. */
export function scrubErrorMessage(message: string): string {
  return message
    .split('\n')[0]
    .replace(/params:.*$/i, 'params: <retirés>')
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '<e-mail>')
    .replace(/\+?\d[\d .-]{5,}\d/g, '<nombre>')
    .replace(/\b[A-Za-z0-9_-]{24,}\b/g, '<jeton>')
    .slice(0, 300) || 'Erreur sans message';
}

/** Ne lève jamais : l'enregistrement d'une erreur ne doit pas en provoquer une autre. */
export async function recordServerError(input: { route: string; kind: string; error: unknown }) {
  try {
    const raw = input.error instanceof Error ? `${input.error.name}: ${input.error.message}` : String(input.error);
    const message = scrubErrorMessage(raw);
    const route = input.route.replace(/\?.*$/, '').replace(/\/\d+(?=\/|$)/g, '/[id]').slice(0, 200) || '/';
    const kind = input.kind.slice(0, 40);
    const fingerprint = createHash('sha256').update(`${kind}|${route}|${message}`).digest('hex');
    await db.insert(errorEvents).values({ fingerprint, route, kind, message })
      .onConflictDoUpdate({ target: errorEvents.fingerprint, set: { count: sql`${errorEvents.count} + 1`, lastAt: new Date() } });
  } catch { /* base indisponible : rien à faire */ }
}
