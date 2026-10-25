'use server';

// Actions de compte et d'équipe (base nextjs/saas-starter, MIT). Authentification : Better Auth.

import { compare } from 'bcryptjs';
import { z } from '@/lib/zod';
import { isAPIError } from 'better-auth/api';
import { and, eq, ne, sql } from 'drizzle-orm';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { db } from '@/lib/db/drizzle';
import { accounts, activityLogs, ActivityType, invitations, teamMembers, teams, users, type User } from '@/lib/db/schema';
import { auth } from '@/lib/auth/auth';
import { revokeTeamGoogleAccess } from '@/lib/google/revoke';
import { getStripe, stripeConfigured } from '@/lib/payments/stripe';
import { getUser, getUserWithTeam } from '@/lib/db/queries';
import { validatedActionWithUser } from '@/lib/auth/middleware';
import { emailConfigured, sendEmail } from '@/lib/email';
import { siteConfig } from '@/lib/config';
import { planForTeam } from '@/lib/plans';
import { siteUrl } from '@/lib/http/site';

async function logActivity(teamId: number | null | undefined, userId: number, type: ActivityType) {
  if (teamId == null) return;
  const ipAddress = (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim() || '';
  await db.insert(activityLogs).values({ teamId, userId, action: type, ipAddress: ipAddress.slice(0, 45) });
}

const emailSchema = z.string().trim().toLowerCase().email('Adresse e-mail invalide.').max(255);
const passwordSchema = z.string().min(10, 'Le mot de passe doit contenir au moins 10 caractères.').max(100);

// Connexion, inscription, mot de passe oublié : gérés par Better Auth depuis le navigateur
// (lib/auth/client.ts → /api/auth/*), ce qui applique la limitation des essais et le contrôle d'origine.

export async function signOut() {
  const user = await getUser();
  if (user) {
    const userWithTeam = await getUserWithTeam(user.id);
    await logActivity(userWithTeam?.teamId, user.id, ActivityType.SIGN_OUT);
  }
  await auth.api.signOut({ headers: await headers() }).catch(() => undefined);
}

/** Message lisible pour une erreur Better Auth (jamais de détail technique). */
function authError(error: unknown, fallback: string): string {
  const code = isAPIError(error) ? String((error.body as { code?: string } | undefined)?.code ?? '') : '';
  const messages: Record<string, string> = {
    INVALID_PASSWORD: 'Le mot de passe actuel est incorrect.',
    PASSWORD_TOO_SHORT: 'Le mot de passe doit contenir au moins 10 caractères.',
    PASSWORD_COMPROMISED: 'Ce mot de passe figure dans une fuite de données connue. Choisissez-en un autre.',
    CREDENTIAL_ACCOUNT_NOT_FOUND: 'Votre compte utilise la connexion Google : définissez d’abord un mot de passe via « Mot de passe oublié ».',
    SESSION_EXPIRED: 'Par sécurité, reconnectez-vous puis recommencez.',
  };
  return messages[code] ?? fallback;
}

const updatePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(100),
  newPassword: passwordSchema,
  confirmPassword: z.string().max(100),
});

export const updatePassword = validatedActionWithUser(updatePasswordSchema, async (data, _, user) => {
  const { currentPassword, newPassword, confirmPassword } = data;
  if (currentPassword === newPassword) return { error: 'Choisissez un mot de passe différent de l’actuel.' };
  if (confirmPassword !== newPassword) return { error: 'Les deux nouveaux mots de passe ne correspondent pas.' };
  try {
    // Les autres appareils sont déconnectés : utile si le mot de passe a fuité.
    await auth.api.changePassword({ body: { currentPassword, newPassword, revokeOtherSessions: true }, headers: await headers() });
  } catch (error) {
    return { error: authError(error, 'Le mot de passe n’a pas pu être changé. Réessayez.') };
  }
  const userWithTeam = await getUserWithTeam(user.id);
  await logActivity(userWithTeam?.teamId, user.id, ActivityType.UPDATE_PASSWORD);
  return { success: 'Mot de passe modifié. Vos autres appareils ont été déconnectés.' };
});

/** Le compte a-t-il un mot de passe (sinon : connexion Google, Microsoft…) ? */
async function credentialOf(userId: number) {
  const [row] = await db.select().from(accounts).where(and(eq(accounts.userId, userId), eq(accounts.providerId, 'credential'))).limit(1);
  return row?.password ? row.password : null;
}

const deleteSchema = z.object({ password: z.string().max(100).optional(), confirm: z.string().max(40).optional() });

export const deleteAccount = validatedActionWithUser(deleteSchema, async ({ password, confirm }, _, user) => {
  const stored = await credentialOf(user.id);
  if (stored) {
    if (!password || !(await compare(password, stored))) return { error: 'Mot de passe incorrect : le compte n’a pas été supprimé.' };
  } else if ((confirm ?? '').trim().toUpperCase() !== 'SUPPRIMER') {
    return { error: 'Tapez SUPPRIMER pour confirmer : le compte n’a pas été supprimé.' };
  }
  const userWithTeam = await getUserWithTeam(user.id);
  const teamId = userWithTeam?.teamId;
  if (teamId) {
    const others = await db.select({ id: teamMembers.id }).from(teamMembers).where(and(eq(teamMembers.teamId, teamId), ne(teamMembers.userId, user.id))).limit(1);
    if (others.length === 0) {
      // Dernier membre : l'abonnement est arrêté et l'espace effacé (demandes, messages… en cascade).
      const [team] = await db.select().from(teams).where(eq(teams.id, teamId)).limit(1);
      if (team?.stripeSubscriptionId && stripeConfigured()) {
        try { await getStripe().subscriptions.cancel(team.stripeSubscriptionId); } catch (error) {
          console.error('Résiliation Stripe impossible', error);
          return { error: 'L’abonnement n’a pas pu être résilié : rien n’a été supprimé. Réessayez ou résiliez-le depuis la page Abonnement.' };
        }
      }
      // Accès Google retiré chez Google avant l'effacement des jetons.
      await revokeTeamGoogleAccess(teamId);
      await db.delete(teams).where(eq(teams.id, teamId));
    }
  }
  // Sessions, comptes Google… supprimés en cascade avec l'utilisateur.
  await db.delete(users).where(eq(users.id, user.id));
  await auth.api.signOut({ headers: await headers() }).catch(() => undefined);
  redirect('/connexion?compte=supprime');
});

const updateAccountSchema = z.object({ name: z.string().trim().min(1, 'Indiquez votre nom.').max(100), email: emailSchema });

export const updateAccount = validatedActionWithUser(updateAccountSchema, async ({ name, email }, _, user) => {
  const userWithTeam = await getUserWithTeam(user.id);
  await db.update(users).set({ name, updatedAt: new Date() }).where(eq(users.id, user.id));
  await logActivity(userWithTeam?.teamId, user.id, ActivityType.UPDATE_ACCOUNT);
  if (email === user.email) return { name, success: 'Informations enregistrées.' };

  const taken = await db.select({ id: users.id }).from(users).where(and(eq(users.email, email), ne(users.id, user.id))).limit(1);
  if (taken.length > 0) return { name, error: 'Cette adresse est déjà utilisée par un autre compte.' };
  try {
    // Nouvelle adresse : elle ne remplace l'ancienne qu'après un clic sur le lien de confirmation.
    await auth.api.changeEmail({ body: { newEmail: email, callbackURL: '/dashboard/compte?email=confirme' }, headers: await headers() });
  } catch (error) {
    return { name, error: authError(error, 'Le changement d’adresse n’a pas pu être lancé. Réessayez.') };
  }
  return { name, success: user.emailVerified ? `Nom enregistré. Un lien de confirmation a été envoyé à ${email} : l’adresse changera après votre clic.` : 'Informations enregistrées.' };
});

async function requireOwner(user: User) {
  const [membership] = await db.select().from(teamMembers).where(eq(teamMembers.userId, user.id)).limit(1);
  return membership?.role === 'owner' ? membership : null;
}

export const removeTeamMember = validatedActionWithUser(z.object({ memberId: z.coerce.number() }), async ({ memberId }, _, user) => {
  const owner = await requireOwner(user);
  if (!owner) return { error: 'Seul un propriétaire peut retirer un membre.' };
  const [target] = await db.select().from(teamMembers).where(and(eq(teamMembers.id, memberId), eq(teamMembers.teamId, owner.teamId))).limit(1);
  if (!target) return { error: 'Membre introuvable.' };
  if (target.userId === user.id) return { error: 'Vous ne pouvez pas vous retirer vous-même.' };
  await db.delete(teamMembers).where(eq(teamMembers.id, target.id));
  await logActivity(owner.teamId, user.id, ActivityType.REMOVE_TEAM_MEMBER);
  return { success: 'Membre retiré de l’équipe.' };
});

const inviteSchema = z.object({ email: emailSchema, role: z.enum(['member', 'owner']) });

export const inviteTeamMember = validatedActionWithUser(inviteSchema, async ({ email, role }, _, user) => {
  const owner = await requireOwner(user);
  if (!owner) return { error: 'Seul un propriétaire peut inviter des membres.' };
  const [team] = await db.select().from(teams).where(eq(teams.id, owner.teamId)).limit(1);
  const plan = planForTeam(team);
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(teamMembers).where(eq(teamMembers.teamId, owner.teamId));
  const [{ pending }] = await db.select({ pending: sql<number>`count(*)::int` }).from(invitations).where(and(eq(invitations.teamId, owner.teamId), eq(invitations.status, 'pending')));
  if (count + pending >= plan.maxMembers) return { error: `Le forfait ${plan.name} comprend ${plan.maxMembers} utilisateur${plan.maxMembers > 1 ? 's' : ''}. Passez à un forfait supérieur pour inviter plus de monde.` };

  const existingMember = await db.select({ id: users.id }).from(users).innerJoin(teamMembers, eq(users.id, teamMembers.userId))
    .where(and(eq(users.email, email), eq(teamMembers.teamId, owner.teamId))).limit(1);
  if (existingMember.length > 0) return { error: 'Cette personne fait déjà partie de l’équipe.' };
  const existingInvitation = await db.select({ id: invitations.id }).from(invitations)
    .where(and(eq(invitations.email, email), eq(invitations.teamId, owner.teamId), eq(invitations.status, 'pending'))).limit(1);
  if (existingInvitation.length > 0) return { error: 'Une invitation est déjà en attente pour cette adresse.' };

  const [invitation] = await db.insert(invitations).values({ teamId: owner.teamId, email, role, invitedBy: user.id, status: 'pending' }).returning();
  await logActivity(owner.teamId, user.id, ActivityType.INVITE_TEAM_MEMBER);

  const link = `${siteUrl()}/inscription?inviteId=${invitation.id}`;
  if (!emailConfigured()) return { success: `Invitation créée. Envoyez ce lien à votre collaborateur : ${link}` };
  await sendEmail({
    to: email,
    fromName: team.name,
    subject: `${team.name} vous invite sur ${siteConfig.name}`,
    text: `Bonjour,\n\n${user.name || user.email} vous invite à rejoindre l’espace ${team.name} sur ${siteConfig.name}.\n\nCréez votre accès ici :\n${link}\n\n${siteConfig.name}`,
  });
  return { success: 'Invitation envoyée.' };
});
