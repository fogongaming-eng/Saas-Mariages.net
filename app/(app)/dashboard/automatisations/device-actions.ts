'use server';

import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db/drizzle';
import { deviceTokens } from '@/lib/db/schema';
import { createDeviceToken } from '@/lib/calls/lookup';
import { requireTeam } from '@/lib/team';

export type DeviceState = { error?: string; token?: string };

/** Accès pour un téléphone : le jeton n'est affiché qu'une fois, seule son empreinte est gardée. */
export async function createDeviceAction(_: DeviceState, formData: FormData): Promise<DeviceState> {
  const { team, user } = await requireTeam();
  const label = String(formData.get('label') ?? '').trim().slice(0, 100) || 'Mon téléphone';
  const existing = await db.select({ id: deviceTokens.id }).from(deviceTokens).where(eq(deviceTokens.teamId, team.id));
  if (existing.length >= 10) return { error: 'Dix appareils au maximum : retirez-en un avant d’en ajouter.' };
  const { token } = await createDeviceToken(team.id, user.id, label);
  revalidatePath('/dashboard/automatisations');
  return { token };
}

export async function revokeDeviceAction(formData: FormData) {
  const { team } = await requireTeam();
  const id = Number(formData.get('id'));
  if (Number.isInteger(id)) await db.delete(deviceTokens).where(and(eq(deviceTokens.id, id), eq(deviceTokens.teamId, team.id)));
  revalidatePath('/dashboard/automatisations');
}
