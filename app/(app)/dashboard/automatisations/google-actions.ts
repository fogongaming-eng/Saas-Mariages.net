'use server';

import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db/drizzle';
import { destinations } from '@/lib/db/schema';
import { pollGmailDestination } from '@/lib/google/gmail-sync';
import { requireTeam } from '@/lib/team';

/** « Vérifier maintenant » : relève immédiate des demandes Mariages.net du Gmail relié. */
export async function pollGmailNowAction(formData: FormData) {
  const { team } = await requireTeam();
  const id = Number(formData.get('id'));
  if (!Number.isInteger(id)) return;
  const [row] = await db.select().from(destinations).where(and(eq(destinations.id, id), eq(destinations.teamId, team.id))).limit(1);
  if (row) await pollGmailDestination(row);
  revalidatePath('/dashboard/automatisations');
  revalidatePath('/dashboard/demandes');
}
