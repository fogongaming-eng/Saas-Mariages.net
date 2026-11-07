import 'server-only';

import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/lib/db/drizzle';
import { ActivityType, activityLogs, invitations, profileLogins, teamMembers, users, type User } from '@/lib/db/schema';
import type { Plan } from '@/lib/plans';

/**
 * Profils de l'équipe : le propriétaire crée un profil par personne (« Léo — Cuisine »), dans la limite de son offre, et
 * chaque appareil s'y connecte en scannant un QR code. Le nombre de profils est limité, pas le nombre d'appareils.
 */

export class ProfileError extends Error {}

export type ProfileActor = { teamId: number; userId: number; isOwner: boolean };

/** Durée de validité d'un QR code de connexion : assez pour sortir son téléphone, trop court pour traîner. */
export const LOGIN_TOKEN_MINUTES = 10;
/** Un appareil connecté à un profil le reste tant qu'il sert (la durée repart à chaque visite). */
export const PROFILE_SESSION_DAYS = 30;
/** Adresse interne d'un profil sans e-mail : domaine réservé (.invalid), jamais joignable ni affichée. */
const PROFILE_EMAIL_DOMAIN = 'profil.aumatly.invalid';

export const isProfileEmail = (email: string) => email.endsWith(`@${PROFILE_EMAIL_DOMAIN}`);

const ProfileInputSchema = z.object({
  name: z.string().trim().min(1, 'Donnez un nom au profil.').max(60, 'Nom trop long (60 caractères au plus).'),
  job: z.string().trim().max(60, 'Métier trop long (60 caractères au plus).').optional().default(''),
});

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

async function log(teamId: number, userId: number | null, action: ActivityType) {
  await db.insert(activityLogs).values({ teamId, userId, action });
}

/** Profils déjà utilisés (membres et invitations en attente) face à la limite de l'offre. */
export async function profileUsage(teamId: number, plan: Plan) {
  const [[{ members }], [{ pending }]] = await Promise.all([
    db.select({ members: sql<number>`count(*)::int` }).from(teamMembers).where(eq(teamMembers.teamId, teamId)),
    db.select({ pending: sql<number>`count(*)::int` }).from(invitations).where(and(eq(invitations.teamId, teamId), eq(invitations.status, 'pending'))),
  ]);
  return { used: Number(members) + Number(pending), max: plan.maxMembers };
}

/** Nouveau profil (propriétaire seulement), sans e-mail ni mot de passe : il s'ouvre sur un appareil par QR code. */
export async function createProfile(actor: ProfileActor, plan: Plan, input: z.input<typeof ProfileInputSchema>): Promise<User> {
  if (!actor.isOwner) throw new ProfileError('Seul le propriétaire du compte crée des profils.');
  const parsed = ProfileInputSchema.safeParse(input);
  if (!parsed.success) throw new ProfileError(parsed.error.issues[0]?.message ?? 'Profil invalide.');
  const usage = await profileUsage(actor.teamId, plan);
  if (usage.used >= usage.max) {
    throw new ProfileError(`Votre offre ${plan.name} comprend ${usage.max} profil${usage.max > 1 ? 's' : ''}. Passez à l’offre supérieure pour en ajouter.`);
  }
  const [profile] = await db.insert(users).values({
    name: parsed.data.name,
    email: `profil-${randomUUID()}@${PROFILE_EMAIL_DOMAIN}`,
    kind: 'profil',
    role: 'member',
  }).returning();
  await db.insert(teamMembers).values({ teamId: actor.teamId, userId: profile!.id, role: 'member', job: parsed.data.job || null });
  await log(actor.teamId, actor.userId, ActivityType.PROFILE_CREATED);
  return profile!;
}

async function memberOf(teamId: number, userId: number) {
  const [row] = await db.select({ user: users, role: teamMembers.role, memberId: teamMembers.id })
    .from(teamMembers).innerJoin(users, eq(users.id, teamMembers.userId))
    .where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId), isNull(users.deletedAt))).limit(1);
  if (!row) throw new ProfileError('Ce profil ne fait pas partie de votre équipe.');
  return row;
}

/** Renommer un profil (propriétaire seulement). */
export async function renameProfile(actor: ProfileActor, userId: number, name: string) {
  if (!actor.isOwner) throw new ProfileError('Seul le propriétaire du compte renomme les profils.');
  const parsed = ProfileInputSchema.shape.name.safeParse(name);
  if (!parsed.success) throw new ProfileError(parsed.error.issues[0]?.message ?? 'Nom invalide.');
  const target = await memberOf(actor.teamId, userId);
  await db.update(users).set({ name: parsed.data, updatedAt: new Date() }).where(eq(users.id, target.user.id));
}

/**
 * QR code de connexion : jeton à usage unique, valable quelques minutes. Le propriétaire en crée pour les profils de
 * l'équipe ; chacun peut en créer pour lui-même (son autre appareil). Le compte d'un autre propriétaire ne s'ouvre jamais ainsi.
 */
export async function createLoginToken(actor: ProfileActor, userId: number): Promise<{ token: string; expiresAt: Date; name: string }> {
  const target = await memberOf(actor.teamId, userId);
  const self = actor.userId === userId;
  if (!self && !actor.isOwner) throw new ProfileError('Seul le propriétaire connecte les appareils des autres profils.');
  if (!self && target.role === 'owner') throw new ProfileError('Le compte d’un propriétaire ne se connecte pas par QR code depuis un autre compte.');
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + LOGIN_TOKEN_MINUTES * 60_000);
  await db.insert(profileLogins).values({ teamId: actor.teamId, userId, createdById: actor.userId, tokenHash: hashToken(token), expiresAt });
  return { token, expiresAt, name: target.user.name || 'ce profil' };
}

/**
 * Le téléphone a scanné le QR code : le jeton est consommé (une seule fois) et le profil est rendu, si le jeton est
 * valable et que le profil fait toujours partie de l'équipe. Toute autre situation : une erreur, rien n'est ouvert.
 */
export async function consumeLoginToken(token: string, device: string | null): Promise<User> {
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) throw new ProfileError('Ce QR code n’est pas valable.');
  const now = new Date();
  // Consommation atomique : deux appareils qui scannent le même code en même temps, un seul passe.
  const [login] = await db.update(profileLogins)
    .set({ usedAt: now, device: device?.slice(0, 120) || null })
    .where(and(eq(profileLogins.tokenHash, hashToken(token)), isNull(profileLogins.usedAt), gt(profileLogins.expiresAt, now)))
    .returning();
  if (!login) throw new ProfileError('Ce QR code a expiré ou a déjà servi. Affichez-en un nouveau sur l’appareil principal.');
  const member = await memberOf(login.teamId, login.userId).catch(() => null);
  if (!member) throw new ProfileError('Ce profil ne fait plus partie de l’équipe.');
  await log(login.teamId, login.userId, ActivityType.PROFILE_DEVICE_CONNECTED);
  return member.user;
}

/** Déconnecter tous les appareils d'un profil (perte d'un téléphone, départ) : le propriétaire, ou le profil lui-même. */
export async function signOutDevices(actor: ProfileActor, userId: number) {
  if (actor.userId !== userId && !actor.isOwner) throw new ProfileError('Seul le propriétaire déconnecte les appareils des autres profils.');
  const target = await memberOf(actor.teamId, userId);
  await db.update(users).set({ sessionsValidAfter: new Date(), updatedAt: new Date() }).where(eq(users.id, target.user.id));
  await db.update(profileLogins).set({ usedAt: new Date() }).where(and(eq(profileLogins.userId, userId), isNull(profileLogins.usedAt)));
  await log(actor.teamId, actor.userId, ActivityType.PROFILE_DEVICES_SIGNED_OUT);
}

/** Retirer un profil (propriétaire seulement) : ses appareils sont déconnectés ; ses tâches restent, à confier à quelqu'un d'autre. */
export async function removeProfile(actor: ProfileActor, userId: number) {
  if (!actor.isOwner) throw new ProfileError('Seul le propriétaire retire des profils.');
  if (actor.userId === userId) throw new ProfileError('Vous ne pouvez pas retirer votre propre profil.');
  const target = await memberOf(actor.teamId, userId);
  if (target.role === 'owner') throw new ProfileError('Un propriétaire ne se retire pas ici.');
  await db.delete(teamMembers).where(eq(teamMembers.id, target.memberId));
  if (target.user.kind === 'profil') {
    await db.update(users).set({ deletedAt: new Date(), sessionsValidAfter: new Date(), updatedAt: new Date() }).where(eq(users.id, userId));
  } else {
    await db.update(users).set({ sessionsValidAfter: new Date(), updatedAt: new Date() }).where(eq(users.id, userId));
  }
  await log(actor.teamId, actor.userId, ActivityType.PROFILE_REMOVED);
}
