'use server';

import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db/drizzle';
import { saveFeedback } from '@/lib/feedback';
import { requireTeam } from '@/lib/team';

export type FeedbackState = { error?: string; success?: string };

/** « Une idée ? Un souci ? » : le message part à l'équipe produit, qui y répondra par un statut visible ici. */
export async function sendFeedbackAction(_: FeedbackState, formData: FormData): Promise<FeedbackState> {
  const { team, user } = await requireTeam();
  const result = await saveFeedback(db, team.id, user.id, {
    kind: formData.get('kind'),
    message: formData.get('message'),
    page: formData.get('page'),
  });
  if (!result.ok) return { error: result.error };
  revalidatePath('/dashboard', 'layout');
  return { success: 'Merci : votre message est bien arrivé à l’équipe Aumatly. La suite donnée s’affichera ici.' };
}
