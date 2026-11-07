'use server';

import { revalidatePath } from 'next/cache';
import { ProductionError, setMemberJob } from '@/lib/production/service';
import { requireTeam } from '@/lib/team';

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
