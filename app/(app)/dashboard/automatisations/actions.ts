'use server';

import { revalidatePath } from 'next/cache';
import { runRefreshScan } from '@/lib/mailbox/run';
import { requireTeam } from '@/lib/team';

export type RefreshScanState = {
  error?: string;
  success?: string;
  read?: number;
};

export async function refreshMailboxScanAction(
  _: RefreshScanState,
  _formData?: FormData,
): Promise<RefreshScanState> {
  const { team } = await requireTeam();
  try {
    const summary = await runRefreshScan(team.id);
    revalidatePath('/dashboard/automatisations');
    revalidatePath('/dashboard/emails');
    if (summary.destinations === 0) {
      return { success: 'Aucune boîte Gmail connectée. Rien à scanner.' };
    }
    if (summary.errors.length > 0) {
      return {
        success: `Scan terminé : ${summary.read} e-mail${summary.read > 1 ? 's' : ''} lu${summary.read > 1 ? 's' : ''}, ${summary.leads} demande${summary.leads > 1 ? 's' : ''} créée${summary.leads > 1 ? 's' : ''}.`,
        error: summary.errors.join(' '),
        read: summary.read,
      };
    }
    return {
      success: `Scan terminé : ${summary.read} e-mail${summary.read > 1 ? 's' : ''} lu${summary.read > 1 ? 's' : ''}, ${summary.leads} demande${summary.leads > 1 ? 's' : ''} créée${summary.leads > 1 ? 's' : ''}.`,
      read: summary.read,
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Le scan a échoué.' };
  }
}