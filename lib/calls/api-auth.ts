import 'server-only';

import { eq } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { teamMembers } from '@/lib/db/schema';
import { getUser } from '@/lib/db/queries';

/** Session web pour une route d'API : utilisateur et équipe, ou null (réponse 401 à l'appelant). */
export async function requireTeamApi(): Promise<{ userId: number; teamId: number } | null> {
  const user = await getUser();
  if (!user) return null;
  const [member] = await db.select({ teamId: teamMembers.teamId }).from(teamMembers).where(eq(teamMembers.userId, user.id)).limit(1);
  return member ? { userId: user.id, teamId: member.teamId } : null;
}
