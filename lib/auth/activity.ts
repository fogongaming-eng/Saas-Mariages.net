import 'server-only';

import { eq } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { activityLogs, ActivityType, teamMembers } from '@/lib/db/schema';

/** Journal « Activité » : chaque nouvelle connexion, avec l'adresse IP (tronquée à 45 caractères). */
export async function recordSignIn(userId: number, ipAddress: string | null) {
  const [membership] = await db.select({ teamId: teamMembers.teamId }).from(teamMembers).where(eq(teamMembers.userId, userId)).limit(1);
  if (!membership) return;
  await db.insert(activityLogs).values({ teamId: membership.teamId, userId, action: ActivityType.SIGN_IN, ipAddress: ipAddress?.slice(0, 45) ?? '' });
}
