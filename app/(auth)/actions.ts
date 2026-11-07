'use server';

// Actions de compte et d'équipe, reprises de nextjs/saas-starter (MIT) et traduites.
// Ajouts : nom d'entreprise et modèles par défaut à l'inscription, mot de passe oublié,
// e-mail d'invitation, suppression réelle des données à la suppression du compte.

import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { and, eq, gt, isNull, ne, sql } from 'drizzle-orm';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { db } from '@/lib/db/drizzle';
import {
  activityLogs, ActivityType, authAccounts, invitations, passwordResets, teamMembers, teams, users,
  type NewUser, type User,
} from '@/lib/db/schema';
import { comparePasswords, hashPassword } from '@/lib/auth/session';
import { openSession } from '@/lib/auth/open-session';
import { shareableAppUrl } from '@/lib/network';
import { createCheckoutSession, getStripe, stripeConfigured } from '@/lib/payments/stripe';
import { getUser, getUserWithTeam } from '@/lib/db/queries';
import { validatedAction, validatedActionWithUser } from '@/lib/auth/middleware';
import { createOwnerWorkspace } from '@/lib/auth/workspace';
import { emailConfigured, sendEmail } from '@/lib/email';
import { siteConfig } from '@/lib/config';
import { planForTeam } from '@/lib/plans';
import { betterAuthInstance } from '@/lib/auth/better-auth';

async function logActivity(teamId: number | null | undefined, userId: number, type: ActivityType) {
  if (teamId == null) return;
  const ipAddress = (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim() || '';
  await db.insert(activityLogs).values({ teamId, userId, action: type, ipAddress: ipAddress.slice(0, 45) });
}

const emailSchema = z.string().trim().toLowerCase().email('Adresse e-mail invalide.').max(255);
const passwordSchema = z.string().min(10, 'Le mot de passe doit contenir au moins 10 caractères.').max(100);

const signInSchema = z.object({ email: emailSchema, password: z.string().min(1).max(100) });

export const signIn = validatedAction(signInSchema, async (data, formData) => {
  const { email, password } = data;
  const rows = await db
    .select({ user: users, team: teams })
    .from(users)
    .leftJoin(teamMembers, eq(users.id, teamMembers.userId))
    .leftJoin(teams, eq(teamMembers.teamId, teams.id))
    .where(and(eq(users.email, email), isNull(users.deletedAt)))
    .limit(1);
  const found = rows[0];
  if (!found || !(await comparePasswords(password, found.user.passwordHash))) {
    return { error: 'E-mail ou mot de passe incorrect.', email };
  }
  // Le mot de passe est vérifié : la session s'ouvre pour ce compte, en remplaçant celle d'un autre compte.
  await Promise.all([openSession(found.user, password), logActivity(found.team?.id, found.user.id, ActivityType.SIGN_IN)]);
  if (formData.get('redirect') === 'checkout') {
    return createCheckoutSession({ team: found.team, priceId: String(formData.get('priceId') ?? '') });
  }
  redirect('/dashboard');
});

const signUpSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  company: z.string().trim().max(100).optional(),
  inviteId: z.string().optional(),
});

export const signUp = validatedAction(signUpSchema, async (data, formData) => {
  const { email, password, company, inviteId } = data;
  const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (existing.length > 0) return { error: 'Un compte existe déjà avec cette adresse. Connectez-vous ou réinitialisez votre mot de passe.', email, company };

  const newUser: NewUser = { email, passwordHash: await hashPassword(password), role: 'owner' };
  const [createdUser] = await db.insert(users).values(newUser).returning();
  if (!createdUser) return { error: 'Création du compte impossible. Réessayez.', email, company };
  await db.insert(authAccounts).values({
    id: randomUUID(), accountId: String(createdUser.id), providerId: 'credential', userId: createdUser.id,
    password: createdUser.passwordHash,
  });

  let teamId: number;
  let userRole: string;
  let createdTeam: typeof teams.$inferSelect | null = null;

  if (inviteId) {
    const [invitation] = await db.select().from(invitations)
      .where(and(eq(invitations.id, Number(inviteId)), eq(invitations.email, email), eq(invitations.status, 'pending')))
      .limit(1);
    if (!invitation) {
      await db.delete(users).where(eq(users.id, createdUser.id));
      return { error: 'Invitation invalide ou expirée.', email };
    }
    teamId = invitation.teamId;
    userRole = invitation.role;
    await db.update(invitations).set({ status: 'accepted' }).where(eq(invitations.id, invitation.id));
    await logActivity(teamId, createdUser.id, ActivityType.ACCEPT_INVITATION);
    [createdTeam] = await db.select().from(teams).where(eq(teams.id, teamId)).limit(1);
  } else {
    createdTeam = await createOwnerWorkspace(createdUser, company);
    teamId = createdTeam.id;
    userRole = 'owner';
    await logActivity(teamId, createdUser.id, ActivityType.CREATE_TEAM);
  }

  await Promise.all([
    ...(inviteId ? [db.insert(teamMembers).values({ userId: createdUser.id, teamId, role: userRole })] : []),
    logActivity(teamId, createdUser.id, ActivityType.SIGN_UP),
    openSession(createdUser, password),
  ]);
  if (formData.get('redirect') === 'checkout') {
    return createCheckoutSession({ team: createdTeam, priceId: String(formData.get('priceId') ?? '') });
  }
  redirect('/dashboard?bienvenue=1');
});

export async function signOut() {
  const user = await getUser();
  if (user) {
    const userWithTeam = await getUserWithTeam(user.id);
    await logActivity(userWithTeam?.teamId, user.id, ActivityType.SIGN_OUT);
  }
  try {
    await betterAuthInstance.api.signOut({ headers: await headers() });
  } catch (error) {
    // La déconnexion ne doit jamais échouer : le témoin historique est supprimé quoi qu'il arrive.
    console.error('Fermeture de la session Better Auth impossible', error instanceof Error ? error.name : 'erreur');
  }
  (await cookies()).delete('session');
}

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export const requestPasswordReset = validatedAction(z.object({ email: emailSchema }), async ({ email }) => {
  const notice = { success: 'Si un compte existe pour cette adresse, un lien de réinitialisation vient d’être envoyé.' };
  if (!emailConfigured()) return { error: 'L’envoi d’e-mails n’est pas encore configuré sur ce serveur. Contactez le support.' };
  const [user] = await db.select().from(users).where(and(eq(users.email, email), isNull(users.deletedAt))).limit(1);
  if (!user) return notice;
  const token = randomBytes(32).toString('hex');
  await db.insert(passwordResets).values({ userId: user.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 60 * 60 * 1000) });
  const link = `${process.env.BASE_URL || 'http://localhost:3000'}/nouveau-mot-de-passe?token=${token}`;
  await sendEmail({
    to: email,
    fromName: siteConfig.name,
    subject: `Réinitialiser votre mot de passe ${siteConfig.name}`,
    text: `Bonjour,\n\nPour choisir un nouveau mot de passe, ouvrez ce lien (valable une heure) :\n${link}\n\nSi vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail.\n\n${siteConfig.name}`,
  });
  return notice;
});

const resetSchema = z.object({ token: z.string().length(64), password: passwordSchema, confirmPassword: z.string() });

export const resetPassword = validatedAction(resetSchema, async ({ token, password, confirmPassword }) => {
  if (password !== confirmPassword) return { error: 'Les deux mots de passe ne correspondent pas.' };
  const [reset] = await db.select().from(passwordResets)
    .where(and(eq(passwordResets.tokenHash, hashToken(token)), isNull(passwordResets.usedAt), gt(passwordResets.expiresAt, new Date())))
    .limit(1);
  if (!reset) return { error: 'Ce lien a expiré ou a déjà servi. Faites une nouvelle demande.' };
  await db.update(passwordResets).set({ usedAt: new Date() }).where(eq(passwordResets.id, reset.id));
  const passwordHash = await hashPassword(password);
  await Promise.all([
    db.update(users).set({ passwordHash, updatedAt: new Date() }).where(eq(users.id, reset.userId)),
    db.update(authAccounts).set({ password: passwordHash, updatedAt: new Date() }).where(and(eq(authAccounts.userId, reset.userId), eq(authAccounts.providerId, 'credential'))),
  ]);
  const [user] = await db.select().from(users).where(eq(users.id, reset.userId)).limit(1);
  if (!user) return { error: 'Ce compte n’existe plus.' };
  await openSession(user, password);
  redirect('/dashboard');
});

const updatePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(100),
  newPassword: passwordSchema,
  confirmPassword: z.string().max(100),
});

export const updatePassword = validatedActionWithUser(updatePasswordSchema, async (data, _, user) => {
  const { currentPassword, newPassword, confirmPassword } = data;
  if (!(await comparePasswords(currentPassword, user.passwordHash))) return { error: 'Le mot de passe actuel est incorrect.' };
  if (currentPassword === newPassword) return { error: 'Choisissez un mot de passe différent de l’actuel.' };
  if (confirmPassword !== newPassword) return { error: 'Les deux nouveaux mots de passe ne correspondent pas.' };
  const userWithTeam = await getUserWithTeam(user.id);
  const passwordHash = await hashPassword(newPassword);
  await Promise.all([
    db.update(users).set({ passwordHash }).where(eq(users.id, user.id)),
    db.update(authAccounts).set({ password: passwordHash, updatedAt: new Date() }).where(and(eq(authAccounts.userId, user.id), eq(authAccounts.providerId, 'credential'))),
    logActivity(userWithTeam?.teamId, user.id, ActivityType.UPDATE_PASSWORD),
  ]);
  return { success: 'Mot de passe modifié.' };
});

export const deleteAccount = validatedActionWithUser(z.object({ password: z.string().min(1).max(100) }), async ({ password }, _, user) => {
  if (!(await comparePasswords(password, user.passwordHash))) return { error: 'Mot de passe incorrect : le compte n’a pas été supprimé.' };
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
      await db.delete(teams).where(eq(teams.id, teamId));
    }
  }
  await db.delete(users).where(eq(users.id, user.id));
  (await cookies()).delete('session');
  redirect('/connexion?compte=supprime');
});

const updateAccountSchema = z.object({ name: z.string().trim().min(1, 'Indiquez votre nom.').max(100), email: emailSchema });

export const updateAccount = validatedActionWithUser(updateAccountSchema, async ({ name, email }, _, user) => {
  const taken = await db.select({ id: users.id }).from(users).where(and(eq(users.email, email), ne(users.id, user.id))).limit(1);
  if (taken.length > 0) return { error: 'Cette adresse est déjà utilisée par un autre compte.' };
  const userWithTeam = await getUserWithTeam(user.id);
  await Promise.all([
    db.update(users).set({ name, email, updatedAt: new Date() }).where(eq(users.id, user.id)),
    logActivity(userWithTeam?.teamId, user.id, ActivityType.UPDATE_ACCOUNT),
  ]);
  return { name, success: 'Informations enregistrées.' };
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

  // Adresse que le collaborateur peut ouvrir depuis son appareil : celle de cet ordinateur sur le réseau local (même
  // Wi-Fi) quand Aumatly n'a pas d'adresse publique.
  const link = `${shareableAppUrl()}/inscription?inviteId=${invitation.id}`;
  if (!emailConfigured()) return { success: `Invitation créée. Envoyez ce lien à votre collaborateur : ${link}` };
  await sendEmail({
    to: email,
    fromName: team.name,
    subject: `${team.name} vous invite sur ${siteConfig.name}`,
    text: `Bonjour,\n\n${user.name || user.email} vous invite à rejoindre l’espace ${team.name} sur ${siteConfig.name}.\n\nCréez votre accès ici :\n${link}\n\n${siteConfig.name}`,
  });
  return { success: 'Invitation envoyée.' };
});
