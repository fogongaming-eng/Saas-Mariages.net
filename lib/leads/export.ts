// Export des demandes en CSV (Excel français : séparateur « ; », UTF-8 avec BOM).
import type { Lead } from '@/lib/db/schema';
import { SOURCE_LABELS, STATUS_META } from '@/components/app/lead-status';

/** Une cellule : guillemets doublés, et pas de formule exécutée par le tableur (=, +, -, @). */
export function csvCell(value: string | number | null | undefined): string {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[";\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Numéro français au format national (06 12 34 56 78) : lisible et jamais pris pour une formule. */
const nationalPhone = (e164: string | null, raw: string | null) => {
  const fr = e164?.match(/^\+33(\d)(\d{2})(\d{2})(\d{2})(\d{2})$/);
  return fr ? `0${fr.slice(1).join(' ')}` : e164 ?? raw;
};
const day = (date: Date) => date.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' });
const isoToFr = (iso: string | null) => (iso ? iso.split('-').reverse().join('/') : '');

export function leadsCsv(rows: Lead[]): string {
  const header = ['Couple', 'E-mail', 'Téléphone', 'Date du mariage', 'Lieu', 'Invités', 'Budget (€)', 'Statut', 'Source', 'Reçue le', 'Dernier contact', 'Notes'];
  const lines = rows.map((lead) => [
    lead.coupleName, lead.email, nationalPhone(lead.phoneE164, lead.phone), isoToFr(lead.weddingDate), lead.location, lead.guests, lead.budget,
    STATUS_META[lead.status]?.label ?? lead.status, SOURCE_LABELS[lead.source] ?? lead.source, day(lead.createdAt),
    lead.lastContactAt ? day(lead.lastContactAt) : '', lead.notes,
  ].map(csvCell).join(';'));
  return `﻿${[header.join(';'), ...lines].join('\r\n')}\r\n`;
}
