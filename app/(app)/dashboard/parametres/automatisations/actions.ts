'use server';

import { revalidatePath } from 'next/cache';
import { automationContext } from '@/lib/automations/context';
import { saveFollowUpDays, setAutomation } from '@/lib/automations/service';
import { requireTeam } from '@/lib/team';

export type AutomationActionResult = { ok: true } | { ok: false; error: string };
export type FollowUpDaysState = { error?: string; success?: string };

/** Pages où l'état des automatisations se lit : elles se mettent à jour après chaque changement. */
const PAGES = ['/dashboard/parametres/automatisations', '/dashboard/parametres', '/dashboard/demandes', '/dashboard/activite'];

/** Une automatisation à la fois ; le service vérifie le propriétaire, la disponibilité et l'avertissement accepté. */
export async function setAutomationAction(input: { id: string; enabled: boolean; consent?: string }): Promise<AutomationActionResult> {
  const { user, team, plan, role } = await requireTeam();
  const result = await setAutomation({ teamId: team.id, userId: user.id, role }, await automationContext(plan), input);
  if (!result.ok) return result;
  for (const page of PAGES) revalidatePath(page);
  return { ok: true };
}

export async function saveFollowUpDaysAction(_: FollowUpDaysState, formData: FormData): Promise<FollowUpDaysState> {
  const { user, team, role } = await requireTeam();
  const result = await saveFollowUpDays({ teamId: team.id, userId: user.id, role }, { days: formData.getAll('days').map(String) });
  if (!result.ok) return { error: result.error };
  revalidatePath('/dashboard/parametres/automatisations');
  return { success: 'Délais enregistrés.' };
}
