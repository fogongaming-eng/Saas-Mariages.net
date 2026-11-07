// Récapitulatif d'une demande, prêt à être lu ou partagé (notification, SMS, chat, document).
// Fonction pure : même résultat pour les mêmes données, aucun appel externe.

export type RecapLead = {
  coupleName: string;
  email: string | null;
  phone: string | null;
  weddingDate: string | null; // AAAA-MM-JJ
  location: string | null;
  guests: number | null;
  budget: number | null;
  message: string | null;
  source: string;
  dateConflict: boolean;
};

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

export function formatDateFr(day: string | null): string | null {
  const match = day?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const month = MONTHS[Number(match[2]) - 1];
  return month ? `${Number(match[3])} ${month} ${match[1]}` : null;
}

const SOURCES: Record<string, string> = { mariages_net: 'Mariages.net', email: 'E-mail', manuel: 'Saisie manuelle', import: 'Import' };

export function buildRecap(lead: RecapLead, options: { maxMessage?: number } = {}): string {
  const max = options.maxMessage ?? 400;
  const lines: string[] = [`Client : ${lead.coupleName}`];
  const date = formatDateFr(lead.weddingDate);
  if (date) lines.push(`Mariage : ${date}${lead.dateConflict ? ' (⚠ date déjà réservée)' : ''}`);
  if (lead.location) lines.push(`Lieu : ${lead.location}`);
  if (lead.guests) lines.push(`Invités : ${lead.guests}`);
  if (lead.budget) lines.push(`Budget : ${lead.budget.toLocaleString('fr-FR')} €`);
  if (lead.email) lines.push(`E-mail : ${lead.email}`);
  if (lead.phone) lines.push(`Téléphone : ${lead.phone}`);
  lines.push(`Origine : ${SOURCES[lead.source] ?? lead.source}`);
  const message = lead.message?.replace(/\s+/g, ' ').trim();
  if (message) lines.push(`Demande : ${message.length > max ? `${message.slice(0, max - 1)}…` : message}`);
  return lines.join('\n');
}
