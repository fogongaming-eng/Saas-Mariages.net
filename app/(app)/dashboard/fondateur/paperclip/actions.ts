'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/admin/guard';
import { createPaperclipIssue, PaperclipError } from '@/lib/paperclip/client';

export type PaperclipTaskState = { error?: string; success?: string; issueId?: string };

export async function createPaperclipTaskAction(_: PaperclipTaskState, formData: FormData): Promise<PaperclipTaskState> {
  await requireAdmin();
  const idempotencyKey = String(formData.get('idempotencyKey') ?? '');
  try {
    const issue = await createPaperclipIssue({
      title: String(formData.get('title') ?? ''),
      description: String(formData.get('description') ?? ''),
      idempotencyKey,
      priority: String(formData.get('priority') ?? 'medium'),
      parentId: String(formData.get('parentId') ?? '') || undefined,
      assigneeAgentId: String(formData.get('assigneeAgentId') ?? '') || undefined,
      blockedByIssueIds: formData.getAll('blockedByIssueId').map(String),
    });
    revalidatePath('/dashboard/fondateur/paperclip');
    return { success: 'Tâche créée dans Paperclip.', issueId: issue.id };
  } catch (error) {
    if (error instanceof PaperclipError) return { error: error.message };
    console.error('Création de tâche Paperclip', error instanceof Error ? error.message : 'erreur inattendue');
    return { error: 'Paperclip n’a pas confirmé la création. Vérifiez son état avant de réessayer.' };
  }
}
