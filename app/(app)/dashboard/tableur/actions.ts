'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireTeam } from '@/lib/team';
import { db } from '@/lib/db/drizzle';
import { leads } from '@/lib/db/schema';
import { desc, eq } from 'drizzle-orm';
import { googleSheetsForTeam, readGoogleSheetForTeam, saveGoogleSheetForTeam } from '@/lib/google/sheets';

export type GoogleSheetActionState = {
  error?: string;
  success?: string;
};

const saveSchema = z.object({
  destinationId: z.coerce.number().int().positive(),
  values: z.string().max(1_000_000, 'Le tableur dépasse la taille maximale autorisée.'),
});

export async function saveGoogleSheetAction(_: GoogleSheetActionState, formData: FormData): Promise<GoogleSheetActionState> {
  const { team } = await requireTeam();
  const parsed = saveSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Tableur invalide.' };
  let values: string[][] = [];
  try {
    const raw = JSON.parse(parsed.data.values);
    if (!Array.isArray(raw)) throw new Error('invalid');
    values = raw.map((row) => (Array.isArray(row) ? row.map((cell) => String(cell ?? '')) : []));
  } catch {
    return { error: 'Le contenu du tableur est invalide.' };
  }
  const targets = await googleSheetsForTeam(team.id);
  if (!targets.some((target) => target.destinationId === parsed.data.destinationId)) {
    return { error: 'Ce tableur Google n’est pas relié à votre espace.' };
  }
  try {
    await saveGoogleSheetForTeam(team.id, parsed.data.destinationId, values);
    revalidatePath('/dashboard/tableur');
    return { success: 'Tableur enregistré dans Google Sheets.' };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Google Sheets n’a pas confirmé l’enregistrement.' };
  }
}

export async function generateProspectsSheetAction(_: GoogleSheetActionState, formData: FormData): Promise<GoogleSheetActionState> {
  const { team } = await requireTeam();
  const targets = await googleSheetsForTeam(team.id);
  if (targets.length === 0) return { error: 'Aucun tableur Google n’est relié à cet espace.' };
  const rows = await db.select().from(leads).where(eq(leads.teamId, team.id)).orderBy(desc(leads.createdAt));
  const values: string[][] = [
    ['Couple', 'E-mail', 'Téléphone', 'Date prévue', 'Lieu', 'Invités', 'Budget estimé', 'Statut', 'Source', 'Reçue le'],
    ...rows.map((lead) => [
      lead.coupleName,
      lead.email ?? '',
      lead.phone ?? '',
      lead.weddingDate ?? '',
      lead.location ?? '',
      lead.guests != null ? String(lead.guests) : '',
      lead.budget != null ? String(lead.budget) : '',
      lead.status,
      lead.source,
      lead.createdAt.toISOString().slice(0, 10),
    ]),
  ];
  try {
    for (const target of targets) {
      await saveGoogleSheetForTeam(team.id, target.destinationId, values);
    }
    revalidatePath('/dashboard/tableur');
    return { success: `${rows.length} demande(s) synchronisée(s) dans le tableur Google.` };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Synchronisation impossible.' };
  }
}
