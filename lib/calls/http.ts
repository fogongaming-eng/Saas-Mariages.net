import 'server-only';

import { eq } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { teamMembers } from '@/lib/db/schema';
import { getUser } from '@/lib/db/queries';
import { teamFromDeviceToken } from './service';

/** Session de l'espace web pour une route d'API : utilisateur et équipe, ou null (réponse 401). */
export async function sessionTeam(): Promise<{ userId: number; teamId: number } | null> {
  const user = await getUser();
  if (!user) return null;
  const [member] = await db.select({ teamId: teamMembers.teamId }).from(teamMembers).where(eq(teamMembers.userId, user.id)).limit(1);
  return member ? { userId: user.id, teamId: member.teamId } : null;
}

/** Équipe de la requête : jeton du téléphone relié (« Bearer aum_… »), sinon session de l'espace web. */
export async function teamForCallRequest(request: Request): Promise<number | null> {
  const device = await teamFromDeviceToken(db, request.headers.get('authorization'));
  if (device) return device.teamId;
  return (await sessionTeam())?.teamId ?? null;
}

// Essais d'appairage par adresse : 10 par tranche de 10 minutes (un code compte 31⁸ combinaisons et ne vit que
// 10 minutes ; la limite coupe court à toute tentative de les essayer en masse).
const attempts = new Map<string, number[]>();
export function tooManyPairingAttempts(request: Request, now = Date.now()): boolean {
  const key = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'local';
  const recent = (attempts.get(key) ?? []).filter((at) => now - at < 10 * 60_000);
  recent.push(now);
  attempts.set(key, recent);
  if (attempts.size > 10_000) attempts.clear();
  return recent.length > 10;
}
