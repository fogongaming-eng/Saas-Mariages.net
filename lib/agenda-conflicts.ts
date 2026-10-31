import { formatWeddingDate } from '@/lib/leads/render';

export type AgendaConflict = {
  date: string;
  couples: string[];
  leadIds: number[];
};

export type AgendaConflictInput = {
  id?: number | string | null;
  coupleName?: string | null;
  weddingDate?: string | Date | null;
  status?: string | null;
};

function normalizeDate(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const text = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const parsed = new Date(`${text}T12:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? text : parsed.toISOString().slice(0, 10);
}

/**
 * Détecte les dates de mariage partagées par plusieurs demandes (ou par une demande et un
 * mariage déjà signé). Chaque groupe de deux demandes ou plus à la même date est un conflit.
 */
export function detectDateConflicts(leads: AgendaConflictInput[]): AgendaConflict[] {
  const groups = new Map<string, AgendaConflictInput[]>();
  for (const lead of leads ?? []) {
    const date = normalizeDate(lead.weddingDate);
    if (!date) continue;
    const list = groups.get(date) ?? [];
    list.push(lead);
    groups.set(date, list);
  }

  const conflicts: AgendaConflict[] = [];
  for (const [date, grouped] of groups) {
    if (grouped.length < 2) continue;
    conflicts.push({
      date,
      couples: grouped.map((lead) => String(lead.coupleName ?? 'Couple sans nom')),
      leadIds: grouped.map((lead) => Number(lead.id)).filter((id) => Number.isFinite(id)),
    });
  }
  return conflicts.sort((a, b) => a.date.localeCompare(b.date));
}

export function isConflictingDate(date: string | Date | null | undefined, conflicts: AgendaConflict[]): boolean {
  const normalized = normalizeDate(date instanceof Date ? date : (date as string));
  return conflicts.some((conflict) => conflict.date === normalized);
}

export function formatDateConflict(date: string | Date | null | undefined): string {
  const normalized = normalizeDate(date instanceof Date ? date : (date as string));
  if (!normalized) return String(date ?? '');
  return formatWeddingDate(normalized);
}

export function formatConflictMessage(conflict: AgendaConflict): string {
  return `⚠️ Date ${formatDateConflict(conflict.date)} : Conflit entre ${conflict.couples.join(' et ')}`;
}

export function conflictMessages(leads: AgendaConflictInput[]): string[] {
  return detectDateConflicts(leads).map(formatConflictMessage);
}