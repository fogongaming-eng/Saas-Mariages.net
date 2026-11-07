'use server';

import { revalidatePath } from 'next/cache';
import { ProductionError, setMemberJob } from '@/lib/production/service';
import QRCode from 'qrcode';
import { requireTeam } from '@/lib/team';
import { shareableAppUrl } from '@/lib/network';
import { ProfileError, createLoginToken, createProfile, removeProfile, signOutDevices } from '@/lib/team/profiles';

export type JobState = { error?: string; success?: string };

/** Métier d'un membre (« Cuisinier »…) : les tâches lui sont confiées en connaissance de cause. */
export async function setMemberJobAction(_: JobState, formData: FormData): Promise<JobState> {
  const { team, user, role } = await requireTeam();
  const userId = Number(formData.get('userId'));
  if (!Number.isInteger(userId) || userId < 1) return { error: 'Membre invalide.' };
  try {
    await setMemberJob({ teamId: team.id, userId: user.id, isOwner: role === 'owner' }, userId, String(formData.get('job') ?? ''));
  } catch (error) {
    if (error instanceof ProductionError) return { error: error.message };
    throw error;
  }
  revalidatePath('/dashboard/equipe');
  return { success: 'Enregistré.' };
}

// ── Profils et connexion des appareils par QR code ──────────────────────────────────────────

export type ProfileState = { error?: string; success?: string };
export type LoginCode = { ok: true; url: string; svg: string; expiresAt: string; name: string } | { ok: false; error: string };

async function profileActor() {
  const { team, user, role, plan } = await requireTeam();
  return { actor: { teamId: team.id, userId: user.id, isOwner: role === 'owner' }, plan };
}

/** « + Nouveau profil » : un nom et un métier ; il s'ouvre ensuite sur un appareil par QR code. */
export async function createProfileAction(_: ProfileState, formData: FormData): Promise<ProfileState> {
  const { actor, plan } = await profileActor();
  try {
    const profile = await createProfile(actor, plan, { name: String(formData.get('name') ?? ''), job: String(formData.get('job') ?? '') });
    revalidatePath('/dashboard/equipe');
    return { success: `Profil « ${profile.name} » créé : « Connecter un appareil » affiche son QR code.` };
  } catch (error) {
    if (error instanceof ProfileError) return { error: error.message };
    throw error;
  }
}

/** QR code de connexion d'un profil : lien à usage unique vers cet ordinateur (même Wi-Fi), valable quelques minutes. */
export async function createLoginCodeAction(userId: number): Promise<LoginCode> {
  const { actor } = await profileActor();
  if (!Number.isInteger(userId) || userId < 1) return { ok: false, error: 'Profil invalide.' };
  try {
    const { token, expiresAt, name } = await createLoginToken(actor, userId);
    const url = `${shareableAppUrl()}/connexion/qr/${token}`;
    const svg = await QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#050505', light: '#ffffff' } });
    return { ok: true, url, svg, expiresAt: expiresAt.toISOString(), name };
  } catch (error) {
    if (error instanceof ProfileError) return { ok: false, error: error.message };
    throw error;
  }
}

export async function signOutDevicesAction(_: ProfileState, formData: FormData): Promise<ProfileState> {
  const { actor } = await profileActor();
  try {
    await signOutDevices(actor, Number(formData.get('userId')));
    revalidatePath('/dashboard/equipe');
    return { success: 'Tous ses appareils sont déconnectés.' };
  } catch (error) {
    if (error instanceof ProfileError) return { error: error.message };
    throw error;
  }
}

export async function removeProfileAction(_: ProfileState, formData: FormData): Promise<ProfileState> {
  const { actor } = await profileActor();
  try {
    await removeProfile(actor, Number(formData.get('userId')));
    revalidatePath('/dashboard/equipe');
    return { success: 'Profil retiré.' };
  } catch (error) {
    if (error instanceof ProfileError) return { error: error.message };
    throw error;
  }
}
