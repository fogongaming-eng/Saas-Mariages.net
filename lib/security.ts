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
