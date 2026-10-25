'use server';

import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { db } from '@/lib/db/drizzle';
import { planMailboxRefresh, refreshMessage } from '@/lib/mailbox/refresh';
import { refreshMailboxes } from '@/lib/mailbox/start';
import { requireTeam } from '@/lib/team';

export type RefreshState = { tone?: 'ok' | 'info' | 'warning'; text?: string; at?: number };

/** Bouton « Actualiser » : avance le prochain passage du tri Gmail pour les boîtes de l'équipe connectée. */
export async function refreshMailboxAction(_previous: RefreshState): Promise<RefreshState> {
  const { team } = await requireTeam();
  const plan = await planMailboxRefresh(db as never, team.id);
  const launch = plan.filter((item) => item.result === 'lance').map((item) => item.destinationId);
  if (launch.length) await refreshMailboxes(team.id, launch, (task) => after(task));
  revalidatePath('/dashboard/emails');
  revalidatePath('/dashboard/automatisations');
  return { ...refreshMessage(plan), at: Date.now() };
}
