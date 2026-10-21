import type { Lead } from '@/lib/db/schema';

export const TEMPLATE_VARIABLES = [
  ['{{prenoms}}', 'Prénoms du couple'],
  ['{{date}}', 'Date du mariage'],
  ['{{lieu}}', 'Lieu'],
  ['{{invites}}', 'Nombre d’invités'],
  ['{{entreprise}}', 'Nom de votre entreprise'],
  ['{{signature}}', 'Votre signature'],
] as const;

export function formatWeddingDate(value: string | null): string {
  if (!value) return '';
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' }).format(date);
}

export function renderTemplate(
  text: string,
  lead: Pick<Lead, 'coupleName' | 'weddingDate' | 'location' | 'guests'>,
  team: { name: string; signature?: string | null }
): string {
  const values: Record<string, string> = {
    '{{prenoms}}': lead.coupleName,
    '{{date}}': formatWeddingDate(lead.weddingDate) || 'votre mariage',
    '{{lieu}}': lead.location || '',
    '{{invites}}': lead.guests ? String(lead.guests) : '',
    '{{entreprise}}': team.name,
    '{{signature}}': team.signature || team.name,
  };
  return text.replace(/\{\{\s*[a-z]+\s*\}\}/gi, (token) => values[token.replace(/\s/g, '').toLowerCase()] ?? token);
}

/**
 * Réponse ou relance ? Décidé par le code, pas par un bouton : si le dernier message de la conversation vient du
 * prestataire (le couple n'a pas répondu), c'est une relance ; sinon (message du couple, ou rien encore), une réponse.
 */
export function nextDraftMode(conversation: { kind: string; createdAt: Date }[]): 'reponse' | 'relance' {
  const last = conversation.filter((m) => m.kind !== 'draft').sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()).at(-1);
  return last?.kind === 'sent' ? 'relance' : 'reponse';
}
