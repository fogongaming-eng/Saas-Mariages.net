import { desc, and, eq, isNull } from 'drizzle-orm';
import { db } from './drizzle';
import { activityLogs, teamMembers, teams, users } from './schema';
import { cookies, headers } from 'next/headers';
import { sessionRevoked, verifyToken } from '@/lib/auth/session';
import { betterAuthInstance } from '@/lib/auth/better-auth';

export async function getUser() {
  const session = await betterAuthInstance.api.getSession({ headers: await headers() });
  const betterAuthUserId = Number(session?.user.id);
  if (Number.isSafeInteger(betterAuthUserId) && betterAuthUserId > 0) {
    const [user] = await db.select().from(users)
      .where(and(eq(users.id, betterAuthUserId), isNull(users.deletedAt))).limit(1);
    if (user) return user;
  }

  const sessionCookie = (await cookies()).get('session');
  if (sessionCookie?.value) {
    try {
      const sessionData = await verifyToken(sessionCookie.value);
      if (typeof sessionData.user?.id === 'number' && new Date(sessionData.expires) >= new Date()) {
        const [user] = await db.select().from(users)
          .where(and(eq(users.id, sessionData.user.id), isNull(users.deletedAt))).limit(1);
        // Appareils déconnectés par le propriétaire (ou par le profil lui-même) : la session ne vaut plus.
        if (user && !sessionRevoked(sessionData, user.sessionsValidAfter)) return user;
      }
    } catch {
      // Continue with the Better Auth session during the migration.
    }
  }

  return null;
}

export async function getUserWithTeam(userId: number) {
  const result = await db
    .select({
      user: users,
      teamId: teamMembers.teamId
    })
    .from(users)
    .leftJoin(teamMembers, eq(users.id, teamMembers.userId))
    .where(eq(users.id, userId))
    .limit(1);

  return result[0];
}

export async function getActivityLogs() {
  const user = await getUser();
  if (!user) {
    throw new Error('User not authenticated');
  }

  return await db
    .select({
      id: activityLogs.id,
      action: activityLogs.action,
      timestamp: activityLogs.timestamp,
      ipAddress: activityLogs.ipAddress,
      userName: users.name
    })
    .from(activityLogs)
    .leftJoin(users, eq(activityLogs.userId, users.id))
    .where(eq(activityLogs.userId, user.id))
    .orderBy(desc(activityLogs.timestamp))
    .limit(10);
}

export async function getTeamForUser() {
  const user = await getUser();
  if (!user) {
    return null;
  }

  const result = await db.query.teamMembers.findFirst({
    where: eq(teamMembers.userId, user.id),
    with: {
      team: {
        with: {
          teamMembers: {
            with: {
              user: {
                columns: {
                  id: true,
                  name: true,
                  email: true
                }
              }
            }
          }
        }
      }
    }
  });

  return result?.team || null;
}
