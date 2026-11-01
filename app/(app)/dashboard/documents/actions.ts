'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireTeam } from '@/lib/team';
import { saveGoogleDocumentForTeam } from '@/lib/google/documents';

export type GoogleDocumentActionState = {
  error?: string;
  success?: string;
};

const saveSchema = z.object({
  destinationId: z.coerce.number().int().positive(),
  content: z.string().max(100_000, 'Le document dépasse la taille maximale de 100 000 caractères.'),
});

export async function saveGoogleDocumentAction(_: GoogleDocumentActionState, formData: FormData): Promise<GoogleDocumentActionState> {
  const { team } = await requireTeam();
  const parsed = saveSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Document invalide.' };
  try {
    await saveGoogleDocumentForTeam(team.id, parsed.data.destinationId, parsed.data.content);
    revalidatePath('/dashboard/documents');
    return { success: 'Document enregistré dans Google Docs.' };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Google Docs n’a pas confirmé l’enregistrement.' };
  }
}
