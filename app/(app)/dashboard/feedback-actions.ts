'use server';

import { revalidatePath } from 'next/cache';
import { feedbackInputSchema, saveFeedback } from '@/lib/feedback';
import { overLimit } from '@/lib/security';
import { requireTeam } from '@/lib/team';

export type FeedbackState = { error?: string; success?: string };

export async function sendFeedbackAction(_: FeedbackState, formData: FormData): Promise<FeedbackState> {
  const { team, user } = await requireTeam();
  if (await overLimit(`retour:${user.id}`, 10, 3_600_000)) return { error: 'Beaucoup de messages en peu de temps : réessayez dans une heure.' };
  const parsed = feedbackInputSchema.safeParse({ kind: formData.get('kind'), message: formData.get('message'), page: formData.get('page') ?? undefined });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  await saveFeedback(team.id, user.id, parsed.data);
  revalidatePath('/dashboard', 'layout');
  return { success: 'Merci ! Votre message est arrivé à l’équipe Aumatly. Vous verrez ici quand il sera pris en compte.' };
}
