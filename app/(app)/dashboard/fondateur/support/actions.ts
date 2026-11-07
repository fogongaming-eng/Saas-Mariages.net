'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/admin/guard';
import { SUPPORT_STATUSES, type SupportStatus } from '@/lib/db/schema';
import { SupportError, adminReply, adminSetStatus } from '@/lib/support/service';

export type AdminSupportState = { error?: string; success?: string; at?: number };

const statusOf = (value: FormDataEntryValue | null): SupportStatus => ((SUPPORT_STATUSES as readonly string[]).includes(String(value)) ? String(value) as SupportStatus : 'attente_utilisateur');

/** Réponse de l'équipe Aumatly à une demande d'assistance (espace fondateur seulement). */
export async function adminReplyAction(_: AdminSupportState, formData: FormData): Promise<AdminSupportState> {
  await requireAdmin();
  const id = Number(formData.get('ticketId'));
  if (!Number.isInteger(id) || id <= 0) return { error: 'Demande introuvable.' };
  try {
    await adminReply(id, String(formData.get('message') ?? ''), statusOf(formData.get('status')));
  } catch (error) {
    return { error: error instanceof SupportError ? error.message : 'La réponse n’a pas pu être envoyée.' };
  }
  revalidatePath('/dashboard/fondateur/support');
  return { success: 'Réponse envoyée.', at: Date.now() };
}

export async function adminStatusAction(formData: FormData) {
  await requireAdmin();
  const id = Number(formData.get('ticketId'));
  if (!Number.isInteger(id) || id <= 0) return;
  await adminSetStatus(id, statusOf(formData.get('status'))).catch(() => undefined);
  revalidatePath('/dashboard/fondateur/support');
}
