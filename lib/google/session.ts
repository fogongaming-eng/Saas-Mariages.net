import 'server-only';

import { eq } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { getUser } from '@/lib/db/queries';
import { teamMembers } from '@/lib/db/schema';

export const OAUTH_COOKIE = 'google_oauth';
export const GOOGLE_SIGN_IN_COOKIE = 'google_sign_in_oauth';
export const RETURN_PATH = '/dashboard/automatisations';

export function appUrl(path: string): URL {
  return new URL(path, (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '') + '/');
}

/** Utilisateur connecté qui est propriétaire de son équipe (seul rôle autorisé à connecter un compte Google). */
export async function currentOwner() {
  const user = await getUser();
  if (!user) return { status: 'anonymous' as const };
  const membership = await db.query.teamMembers.findFirst({ where: eq(teamMembers.userId, user.id), with: { team: true } });
  if (!membership) return { status: 'anonymous' as const };
  if (membership.role !== 'owner') return { status: 'forbidden' as const };
  return { status: 'owner' as const, user, team: membership.team };
}
