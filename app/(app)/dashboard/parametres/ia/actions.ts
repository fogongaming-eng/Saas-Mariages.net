'use server';

import { revalidatePath } from 'next/cache';
import { adminEmails } from '@/lib/admin/service';
import { mayManageInstanceKey } from '@/lib/ai/key-format';
import { saveGeminiKey } from '@/lib/ai/key-store';
import { requireTeam } from '@/lib/team';

export type AiKeyState = { error?: string; success?: string; at?: number };

/** « Coller la clé » (Paramètres › IA) : vérifiée chez Google, enregistrée dans .env, en service tout de suite. */
export async function saveGeminiKeyAction(_: AiKeyState, formData: FormData): Promise<AiKeyState> {
  const { user, role } = await requireTeam();
  if (!mayManageInstanceKey(user.email, role, adminEmails())) {
    return { error: 'La clé de l’IA vaut pour toute l’installation : seul son responsable peut la régler.' };
  }
  const result = await saveGeminiKey(String(formData.get('key') ?? ''));
  if (!result.ok) return { error: result.error };
  revalidatePath('/dashboard/parametres/ia');
  return { success: `Clé vérifiée et enregistrée : Gemini (« ${result.model} ») est en service.`, at: Date.now() };
}
