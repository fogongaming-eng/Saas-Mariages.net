'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { db } from '@/lib/db/drizzle';
import { requireTeam } from '@/lib/team';
import { createWorkTask, setWorkTaskStatus, WorkTaskError } from '@/lib/tasks/service';
import type { WorkTaskStatus } from '@/lib/db/schema';

export type TaskActionState = { error?: string; success?: string };

export async function createTaskAction(_: TaskActionState, formData: FormData): Promise<TaskActionState> {
  const { team } = await requireTeam();
  const parentValue = String(formData.get('parentId') ?? '');
  const dependencies = formData.getAll('dependencyId').map(Number);
  const input = {
    title: String(formData.get('title') ?? ''),
    description: String(formData.get('description') ?? ''),
    parentId: parentValue ? Number(parentValue) : null,
    dueDate: String(formData.get('dueDate') ?? '') || null,
    dependsOnTaskIds: dependencies,
  };
  try {
    await createWorkTask(db, team.id, input);
    revalidatePath('/dashboard/taches');
    return { success: 'Tâche créée.' };
  } catch (error) {
    if (error instanceof WorkTaskError || error instanceof z.ZodError) return { error: error.message };
    console.error('Création de tâche', error instanceof Error ? error.message : 'erreur inattendue');
    return { error: 'La tâche n’a pas pu être créée. Réessayez.' };
  }
}

export async function updateTaskStatusAction(_: TaskActionState, formData: FormData): Promise<TaskActionState> {
  const { team } = await requireTeam();
  const parsed = z.object({
    taskId: z.coerce.number().int().positive(),
    status: z.enum(['a_faire', 'en_cours', 'terminee']),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Statut invalide.' };
  try {
    await setWorkTaskStatus(db, team.id, parsed.data.taskId, parsed.data.status as WorkTaskStatus);
    revalidatePath('/dashboard/taches');
    return { success: 'Statut enregistré.' };
  } catch (error) {
    if (error instanceof WorkTaskError) return { error: error.message };
    console.error('Mise à jour de tâche', error instanceof Error ? error.message : 'erreur inattendue');
    return { error: 'Le statut n’a pas pu être modifié. Réessayez.' };
  }
}
