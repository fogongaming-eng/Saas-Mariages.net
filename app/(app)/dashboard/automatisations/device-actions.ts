'use server';

import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db/drizzle';
import { revokeDevice } from '@/lib/calls/service';
import { requireTeam } from '@/lib/team';

/** Retire un téléphone relié : son accès cesse aussitôt (seulement dans l'équipe de la personne connectée). */
export async function revokeDeviceAction(formData: FormData) {
  const { team } = await requireTeam();
  const id = Number(formData.get('id'));
  if (Number.isInteger(id) && id > 0) await revokeDevice(db, team.id, id);
  revalidatePath('/dashboard/automatisations');
}
