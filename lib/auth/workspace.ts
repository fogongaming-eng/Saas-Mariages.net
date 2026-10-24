import 'server-only';

// Création de l'espace d'un nouveau compte (équipe, profil, modèles, adresse de réception),
// quelle que soit la façon de s'inscrire : e-mail + mot de passe, Google, Microsoft…
// Appelée par Better Auth juste après la création du compte, et en filet de sécurité à
// l'ouverture de l'espace client : elle ne fait rien si l'espace existe déjà.

import { and, eq } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { activityLogs, ActivityType, businessProfiles, invitations, teamMembers, teams, templates } from '@/lib/db/schema';
import { ensureInboundToken } from '@/lib/leads/service';

export const DEFAULT_TEMPLATES = [
  {
    name: 'Première réponse',
    kind: 'reponse' as const,
    subject: 'Votre mariage du {{date}} — {{entreprise}}',
    body: 'Bonjour {{prenoms}},\n\nMerci beaucoup pour votre message et félicitations pour votre mariage !\n\n[Présentez en deux phrases votre approche et ce qui vous rend unique.]\n\nPour vous proposer une offre adaptée, pourriez-vous me dire en quelques mots comment vous imaginez cette journée ? Je vous propose aussi un appel de 15 minutes cette semaine, au moment qui vous arrange.\n\nBelle journée,\n{{signature}}',
  },
  {
    name: 'Relance douce',
    kind: 'relance' as const,
    subject: 'Suite à votre demande — {{entreprise}}',
    body: 'Bonjour {{prenoms}},\n\nJe me permets de revenir vers vous au sujet de votre mariage du {{date}}. Avez-vous eu le temps de réfléchir à votre projet ?\n\nJe reste disponible pour un appel ou pour répondre à vos questions.\n\nBelle journée,\n{{signature}}',
  },
];

type NewAccount = { id: number; email: string; name?: string | null; emailVerified?: boolean };

const log = (teamId: number, userId: number, action: ActivityType) => db.insert(activityLogs).values({ teamId, userId, action });

/**
 * - `inviteId` : invitation reçue par lien ; acceptée seulement si elle vise cette adresse.
 * - Sans lien, une invitation en attente n'est acceptée que si l'adresse est confirmée (ex. Google).
 * - Sinon un nouvel espace est créé au nom de l'entreprise indiquée.
 */
export async function ensureWorkspace(user: NewAccount, opts: { company?: string | null; inviteId?: string | number | null } = {}) {
  const existing = await db.select({ teamId: teamMembers.teamId }).from(teamMembers).where(eq(teamMembers.userId, user.id)).limit(1);
  if (existing[0]) return existing[0].teamId;

  const email = user.email.toLowerCase();
  const inviteId = Number(opts.inviteId);
  const invitation = (await db.select().from(invitations).where(and(
    eq(invitations.email, email),
    eq(invitations.status, 'pending'),
    ...(Number.isInteger(inviteId) && inviteId > 0 ? [eq(invitations.id, inviteId)] : []),
  )).limit(1))[0];

  if (invitation && (Number.isInteger(inviteId) || user.emailVerified)) {
    await db.update(invitations).set({ status: 'accepted' }).where(eq(invitations.id, invitation.id));
    await db.insert(teamMembers).values({ userId: user.id, teamId: invitation.teamId, role: invitation.role });
    await log(invitation.teamId, user.id, ActivityType.ACCEPT_INVITATION);
    return invitation.teamId;
  }

  const company = opts.company?.trim().slice(0, 100) || null;
  const [team] = await db.insert(teams).values({ name: company || user.name?.trim().slice(0, 100) || email.split('@')[0] }).returning();
  await Promise.all([
    ensureInboundToken(team),
    db.insert(businessProfiles).values({ teamId: team.id, replyEmail: email, signature: company }),
    db.insert(templates).values(DEFAULT_TEMPLATES.map((template) => ({ ...template, teamId: team.id }))),
    db.insert(teamMembers).values({ userId: user.id, teamId: team.id, role: 'owner' }),
  ]);
  await log(team.id, user.id, ActivityType.CREATE_TEAM);
  await log(team.id, user.id, ActivityType.SIGN_UP);
  return team.id;
}
