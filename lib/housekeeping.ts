import 'server-only';

// Ménage régulier (tâche planifiée « relances ») : ne garder que ce qui sert.

import { and, isNull, lt } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { activityLogs, callEvents, devicePairings, rateLimits } from '@/lib/db/schema';

const DAY = 86_400_000;

export async function cleanUp(now = Date.now()) {
  const yesterday = new Date(now - DAY);
  // Numéros qui ne correspondent à aucune demande : utiles seulement pour l'alerte en direct sur
  // l'ordinateur. Ce sont des données de tiers : effacées au bout de 24 heures.
  const calls = await db.delete(callEvents).where(and(isNull(callEvents.leadId), lt(callEvents.createdAt, yesterday))).returning({ id: callEvents.id });
  // Codes d'appairage expirés (valables quelques minutes, à usage unique).
  const pairings = await db.delete(devicePairings).where(lt(devicePairings.expiresAt, yesterday)).returning({ id: devicePairings.id });
  // Compteurs anti-abus : fenêtres de quelques minutes seulement.
  const limits = await db.delete(rateLimits).where(lt(rateLimits.lastRequest, now - DAY)).returning({ key: rateLimits.key });
  // Journal de sécurité (connexions, changements de compte) : 12 mois (la CNIL recommande 6 mois à 1 an).
  const logs = await db.delete(activityLogs).where(lt(activityLogs.timestamp, new Date(now - 365 * DAY))).returning({ id: activityLogs.id });
  return { unknownCalls: calls.length, pairings: pairings.length, rateLimits: limits.length, activityLogs: logs.length };
}
