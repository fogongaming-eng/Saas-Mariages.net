import 'server-only';

import { createHash, timingSafeEqual } from 'node:crypto';

/** Comparaison à durée constante (évite de deviner un secret caractère par caractère). */
export function sameSecret(given: string | null | undefined, expected: string | null | undefined): boolean {
  if (!given || !expected) return false;
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

/** Tâches planifiées : « Authorization: Bearer <CRON_SECRET> ». */
export function cronAuthorized(authorization: string | null): boolean {
  const secret = process.env.CRON_SECRET;
  return Boolean(secret) && sameSecret(authorization, `Bearer ${secret}`);
}

/**
 * Limitation simple du nombre d'essais (fenêtre glissante), partagée entre serveurs via la base.
 * Renvoie true si la limite est dépassée.
 */
export async function overLimit(key: string, max: number, windowMs: number): Promise<boolean> {
  const { db } = await import('@/lib/db/drizzle');
  const { rateLimits } = await import('@/lib/db/schema');
  const { eq } = await import('drizzle-orm');
  const now = Date.now();
  const [row] = await db.select().from(rateLimits).where(eq(rateLimits.key, key)).limit(1);
  if (!row || now - row.lastRequest > windowMs) {
    await db.insert(rateLimits).values({ key, count: 1, lastRequest: now })
      .onConflictDoUpdate({ target: rateLimits.key, set: { count: 1, lastRequest: now } });
    return false;
  }
  await db.update(rateLimits).set({ count: row.count + 1 }).where(eq(rateLimits.key, key));
  return row.count + 1 > max;
}

/** Adresse IP du client (derrière l'hébergeur), pour la limitation des essais. */
export function clientIp(headers: Headers): string {
  return headers.get('x-forwarded-for')?.split(',')[0]?.trim() || headers.get('x-real-ip') || 'inconnue';
}
