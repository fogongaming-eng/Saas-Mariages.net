'use server';

import { revalidatePath } from 'next/cache';
import { requireTeam } from '@/lib/team';
import { db } from '@/lib/db/drizzle';
import { leads } from '@/lib/db/schema';
import { desc, eq } from 'drizzle-orm';
import { googleSheetsForTeam, saveGoogleSheetForTeam } from '@/lib/google/sheets';

export type GoogleSheetActionState = {
  error?: string;
  success?: string;
};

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
