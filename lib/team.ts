import 'server-only';

import { eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { db } from '@/lib/db/drizzle';
import { teamMembers } from '@/lib/db/schema';
import { getUser } from '@/lib/db/queries';
import { planForTeam } from '@/lib/plans';
import { ensureWorkspace } from '@/lib/auth/workspace';

/** Utilisateur connecté, son équipe et son rôle ; redirige vers la connexion sinon. */
export async function requireTeam() {
  const user = await getUser();
  if (!user) redirect('/connexion');
  let membership = await db.query.teamMembers.findFirst({ where: eq(teamMembers.userId, user.id), with: { team: true } });
  if (!membership) {
    // Filet de sécurité (ex. compte créé par Google pendant une coupure) : l'espace est créé maintenant.
    await ensureWorkspace(user);
    membership = await db.query.teamMembers.findFirst({ where: eq(teamMembers.userId, user.id), with: { team: true } });
    if (!membership) redirect('/connexion');
  }
  return { user, team: membership.team, role: membership.role, plan: planForTeam(membership.team) };
}
