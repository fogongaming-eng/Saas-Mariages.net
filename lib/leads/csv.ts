import { parseFrenchDate } from '@/lib/leads/parse-email';

// Import CSV (export Excel de Mariages.net enregistré en CSV, ou tout tableur).
// Les colonnes sont reconnues par leur nom ; séparateur « ; » ou « , » détecté automatiquement.

export type CsvLead = {
  coupleName: string; email: string | null; phone: string | null; weddingDate: string | null;
  guests: number | null; location: string | null; budget: number | null; message: string | null;
};

const COLUMNS: Record<keyof CsvLead, RegExp> = {
  // Début du nom de colonne : « Nom des mariés », « Couple », « Client »… mais jamais « Nombre d'invités » ni « Contact e-mail ».
  coupleName: /^(?:nom(?!bre)|pr[ée]noms?|client|couple|mari[ée]e?s?|name)\b|^contact$/i,
  email: /e-?mail|courriel/i,
  phone: /t[ée]l|phone|portable|mobile/i,
  weddingDate: /date/i,
  guests: /invit|convives|personnes|guests/i,
  location: /lieu|ville|r[ée]gion|localisation|location/i,
  budget: /budget/i,
  message: /message|commentaire|demande|description/i,
};

function splitLine(line: string, separator: string): string[] {
  const cells: string[] = [];
  let current = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (quoted && line[i + 1] === '"') { current += '"'; i++; } else quoted = !quoted;
    } else if (char === separator && !quoted) { cells.push(current.trim()); current = ''; }
    else current += char;
  }
  cells.push(current.trim());
  return cells;
}

/** Découpe en lignes en respectant les retours à la ligne entre guillemets. */
function splitRows(text: string): string[] {
  const rows: string[] = [];
  let current = '';
  let quoted = false;
  for (const char of text.replace(/^﻿/, '')) {
    if (char === '"') quoted = !quoted;
    if ((char === '\n' || char === '\r') && !quoted) {
      if (current.trim()) rows.push(current);
      current = '';
    } else current += char;
  }
  if (current.trim()) rows.push(current);
  return rows;
}

const toNumber = (value: string | undefined) => {
  const number = Number((value ?? '').replace(/[^\d,.]/g, '').replace(',', '.'));
  return Number.isFinite(number) && number > 0 ? Math.round(number) : null;
};

export function parseLeadsCsv(text: string): CsvLead[] {
  const rows = splitRows(text);
  if (rows.length < 2) return [];
  const separator = (rows[0].match(/;/g)?.length ?? 0) >= (rows[0].match(/,/g)?.length ?? 0) ? ';' : ',';
  const header = splitLine(rows[0], separator);
  const index = Object.fromEntries(
    (Object.keys(COLUMNS) as (keyof CsvLead)[]).map((key) => [key, header.findIndex((name) => COLUMNS[key].test(name.trim()))])
  ) as Record<keyof CsvLead, number>;
  if (index.coupleName < 0 && index.email < 0) return [];

  return rows.slice(1).map((row) => {
    const cells = splitLine(row, separator);
    const cell = (key: keyof CsvLead) => (index[key] >= 0 ? cells[index[key]]?.trim() || undefined : undefined);
    const email = cell('email')?.toLowerCase().match(/[^\s@]+@[^\s@]+\.[^\s@]+/)?.[0] ?? null;
    return {
      coupleName: (cell('coupleName') || email?.split('@')[0] || 'Couple sans nom').slice(0, 160),
      email,
      phone: cell('phone')?.replace(/[^\d+]/g, '').slice(0, 40) || null,
      weddingDate: cell('weddingDate') ? parseFrenchDate(cell('weddingDate')!) : null,
      guests: toNumber(cell('guests')),
      location: cell('location')?.slice(0, 200) ?? null,
      budget: toNumber(cell('budget')),
      message: cell('message')?.slice(0, 10000) ?? null,
    };
  }).filter((lead) => lead.coupleName || lead.email);
}
