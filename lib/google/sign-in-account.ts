import 'server-only';

import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { hashPassword } from '@/lib/auth/session';
import { createOwnerWorkspace } from '@/lib/auth/workspace';
import { db } from '@/lib/db/drizzle';
import { ActivityType, activityLogs, authAccounts, teamMembers, teams, users, type User } from '@/lib/db/schema';
import type { GoogleIdentity } from './oauth';

export class GoogleSignInAccountError extends Error {
  constructor(public code: 'account_disabled' | 'email_conflict') {
    super(`Connexion Google : ${code}`);
  }
}

export async function authenticateGoogleIdentity(identity: GoogleIdentity) {
  const [bySubject] = await db.select().from(users).where(eq(users.googleSubject, identity.subject)).limit(1);
  const [byEmail] = await db.select().from(users).where(eq(users.email, identity.email)).limit(1);
  if (bySubject && byEmail && bySubject.id !== byEmail.id) throw new GoogleSignInAccountError('email_conflict');

  let user: User;
  let created = false;
  const existing = bySubject ?? byEmail;
  if (existing) {
    if (existing.deletedAt) throw new GoogleSignInAccountError('account_disabled');
    if (existing.googleSubject && existing.googleSubject !== identity.subject) {
      throw new GoogleSignInAccountError('email_conflict');
    }
    if (!existing.googleSubject) {
      await db.update(users).set({ googleSubject: identity.subject }).where(eq(users.id, existing.id));
    }
    user = { ...existing, googleSubject: existing.googleSubject ?? identity.subject };
  } else {
    const [inserted] = await db.insert(users).values({
      email: identity.email,
      googleSubject: identity.subject,
      passwordHash: await hashPassword(randomBytes(48).toString('base64url')),
      role: 'owner',
    }).returning();
    if (!inserted) throw new Error('Création du compte Google impossible.');
    user = inserted;
    created = true;
  }

  const [membership] = await db.select({ team: teams, role: teamMembers.role })
    .from(teamMembers)
    .innerJoin(teams, eq(teamMembers.teamId, teams.id))
    .where(eq(teamMembers.userId, user.id))
    .limit(1);
  const team = membership?.team ?? await createOwnerWorkspace(user);
  const role = membership?.role ?? 'owner';
  await db.insert(authAccounts).values({
    id: `google-${user.id}`,
    accountId: identity.subject,
    providerId: 'google',
    userId: user.id,
  }).onConflictDoNothing();

  await db.insert(activityLogs).values({
    teamId: team.id,
    userId: user.id,
    action: created ? ActivityType.SIGN_UP : ActivityType.SIGN_IN,
  });
  if (created) {
    await db.insert(activityLogs).values({ teamId: team.id, userId: user.id, action: ActivityType.CREATE_TEAM });
  }
  return { user, team, role, created };
}
