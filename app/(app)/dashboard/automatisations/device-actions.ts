'use server';

import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db/drizzle';
import { deviceTokens } from '@/lib/db/schema';
import { requireTeam } from '@/lib/team';

export async function revokeDeviceAction(formData: FormData) {
  const { team } = await requireTeam();
  const id = Number(formData.get('id'));
  if (Number.isInteger(id)) await db.delete(deviceTokens).where(and(eq(deviceTokens.id, id), eq(deviceTokens.teamId, team.id)));
  revalidatePath('/dashboard/automatisations');
}
