import 'server-only';

import * as XLSX from 'xlsx';
import type { Team } from '@/lib/db/schema';
import { parseLeadsCsv } from '@/lib/leads/csv';
import { createLead } from '@/lib/leads/service';

/** Taille maximale d'un fichier de clients importé (CSV ou Excel). */
export const TAILLE_MAX_IMPORT = 5_000_000;
const LIGNES_MAX = 1000;

/**
 * Importe un fichier de clients (CSV, ou première feuille d'un classeur Excel) : une demande par ligne reconnue.
 * Même clé que l'import CSV des demandes : réimporter le même fichier ne crée pas de doublon.
 * Partagé par l'ancienne page Clients (action serveur) et l'API de la nouvelle interface.
 */
export async function importLeadsFile(team: Team, userId: number, fichier: { name: string; bytes: Buffer }): Promise<{ imported: number; error?: string }> {
  if (fichier.bytes.length === 0) return { imported: 0, error: 'Aucun fichier sélectionné.' };
  if (fichier.bytes.length > TAILLE_MAX_IMPORT) return { imported: 0, error: 'Fichier trop volumineux (5 Mo maximum).' };
  let parsed: ReturnType<typeof parseLeadsCsv> = [];
  if (fichier.name.toLowerCase().endsWith('.csv')) {
    parsed = parseLeadsCsv(fichier.bytes.toString('utf8'));
  } else {
    const workbook = XLSX.read(fichier.bytes, { type: 'buffer' });
    const sheetName = workbook.SheetNames[0];
    if (!sheetName) return { imported: 0, error: 'Feuille Excel introuvable.' };
    const rows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[sheetName]!, { header: 1, defval: '', raw: false });
    const csv = rows
      .map((row) => (Array.isArray(row) ? row : []).map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
    parsed = parseLeadsCsv(csv);
  }
  if (parsed.length === 0) return { imported: 0, error: 'Aucun client reconnu : la première ligne doit contenir les noms de colonnes (Nom, E-mail, Date…).' };
  let imported = 0;
  for (const lead of parsed.slice(0, LIGNES_MAX)) {
    const externalId = lead.email ? `csv:${lead.email}:${lead.weddingDate ?? ''}` : null;
    const created = await createLead(team, lead, { source: 'import', externalId, userId });
    if (created) imported += 1;
  }
  return { imported };
}
