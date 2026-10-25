/**
 * Bouton « Actualiser » du tri Gmail : décide quelles boîtes de l'équipe relancer tout de suite.
 * Le tri reste automatique (toutes les 2 minutes) ; ce bouton ne fait qu'avancer le prochain passage.
 * Une même boîte n'est pas relancée plus d'une fois toutes les 30 secondes, et une boîte « à reconnecter » est sautée.
 */
import { eq } from 'drizzle-orm';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import { mailboxSyncs } from '@/lib/db/schema';
import { gmailDestinations } from './sync';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = PgDatabase<any, any, any>;

export const REFRESH_MIN_INTERVAL_MS = 30_000;

export type RefreshPlan = {
  destinationId: number;
  email: string;
  result: 'lance' | 'recent' | 'a_reconnecter';
  /** Pour « recent » : secondes depuis le dernier passage ou la dernière demande. */
  secondsAgo?: number;
};

/** Dernière demande d'actualisation par boîte (mémoire du serveur : évite deux relances sur un double clic). */
const lastRequests = new Map<number, number>();

export async function planMailboxRefresh(
  db: Db,
  teamId: number,
  options: { now?: () => Date; requested?: Map<number, number>; minIntervalMs?: number } = {},
): Promise<RefreshPlan[]> {
  const now = (options.now ?? (() => new Date()))().getTime();
  const requested = options.requested ?? lastRequests;
  const minInterval = options.minIntervalMs ?? REFRESH_MIN_INTERVAL_MS;
  const boxes = await gmailDestinations(db, teamId);
  const syncs = boxes.length
    ? await db.select().from(mailboxSyncs).where(eq(mailboxSyncs.teamId, teamId))
    : [];

  const plan: RefreshPlan[] = [];
  for (const box of boxes) {
    const email = (box.config as Record<string, string>).email ?? '';
    const sync = syncs.find((row: typeof mailboxSyncs.$inferSelect) => row.destinationId === box.id);
    if (sync?.status === 'a_reconnecter') {
      plan.push({ destinationId: box.id, email, result: 'a_reconnecter' });
      continue;
    }
    const lastPass = sync?.lastSyncAt ? new Date(sync.lastSyncAt).getTime() : 0;
    const latest = Math.max(lastPass, requested.get(box.id) ?? 0);
    if (latest && now - latest < minInterval) {
      plan.push({ destinationId: box.id, email, result: 'recent', secondsAgo: Math.max(0, Math.round((now - latest) / 1000)) });
      continue;
    }
    requested.set(box.id, now);
    plan.push({ destinationId: box.id, email, result: 'lance' });
  }
  return plan;
}

/** Message affiché après le clic, à partir du plan. */
export function refreshMessage(plan: RefreshPlan[]): { tone: 'ok' | 'info' | 'warning'; text: string } {
  if (plan.length === 0) return { tone: 'warning', text: 'Aucune boîte Gmail connectée : connectez Google en cochant Gmail.' };
  const launched = plan.filter((p) => p.result === 'lance').length;
  const reconnect = plan.filter((p) => p.result === 'a_reconnecter');
  if (launched > 0) {
    const extra = reconnect.length ? ` ${reconnect.length} boîte${reconnect.length > 1 ? 's' : ''} à reconnecter dans Connexions.` : '';
    return { tone: 'ok', text: `Actualisation lancée${plan.length > 1 ? ` (${launched} boîte${launched > 1 ? 's' : ''})` : ''}.${extra}` };
  }
  if (reconnect.length === plan.length) return { tone: 'warning', text: 'Google a retiré l’accès : reconnectez Google dans Connexions.' };
  const freshest = Math.min(...plan.filter((p) => p.result === 'recent').map((p) => p.secondsAgo ?? 0));
  return { tone: 'info', text: `Déjà à jour (dernier passage il y a ${freshest} s).` };
}

/** Pour les tests : oublie les demandes mémorisées. */
export function forgetRefreshRequests() {
  lastRequests.clear();
}
