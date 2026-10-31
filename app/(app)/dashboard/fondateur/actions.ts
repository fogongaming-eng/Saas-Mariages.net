'use server';

import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db/drizzle';
import { requireAdmin } from '@/lib/admin/guard';
import { answerFeedback, markContactRead } from '@/lib/admin/service';

export async function markMessageRead(formData: FormData) {
  await requireAdmin();
  const id = Number(formData.get('id'));
  if (Number.isInteger(id) && id > 0) await markContactRead(db, id);
  revalidatePath('/dashboard/fondateur');
}

/** Le fondateur répond lui-même à un retour (même règle que l'équipe d'agents : une note pour « livré » ou « refusé »). */
export async function answerFeedbackAction(formData: FormData) {
  await requireAdmin();
  const id = Number(formData.get('id'));
  if (Number.isInteger(id) && id > 0) await answerFeedback(db, id, { status: formData.get('status'), note: formData.get('note') });
  revalidatePath('/dashboard/fondateur');
}
