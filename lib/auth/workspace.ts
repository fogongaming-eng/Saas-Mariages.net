import 'server-only';

import { db } from '@/lib/db/drizzle';
import { businessProfiles, teamMembers, teams, templates, type Team, type User } from '@/lib/db/schema';
import { ensureInboundToken } from '@/lib/leads/service';
import { DEFAULT_TEMPLATES } from './default-templates';

export async function createOwnerWorkspace(user: User, companyName?: string): Promise<Team> {
  const name = companyName?.trim() || user.email.split('@')[0] || user.email;
  const [team] = await db.insert(teams).values({ name }).returning();
  if (!team) throw new Error('Création de l’espace impossible.');

  await ensureInboundToken(team);
  await Promise.all([
    db.insert(businessProfiles).values({
      teamId: team.id,
      replyEmail: user.email,
      signature: companyName?.trim() || null,
    }),
    db.insert(templates).values(DEFAULT_TEMPLATES.map((template) => ({ ...template, teamId: team.id }))),
    db.insert(teamMembers).values({ userId: user.id, teamId: team.id, role: 'owner' }),
  ]);
  return team;
}
