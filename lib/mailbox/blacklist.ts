/** Liste noire absolue : alertes et notifications de ces plateformes ne sont jamais des demandes de mariage. */
export const BLACKLISTED_DOMAINS = [
  'supabase.io',
  'supabase.com',
  'github.com',
  'vercel.com',
  'stripe.com',
  'google.com',
  'linkedin.com',
  'facebookmail.com',
  'notion.so',
  'accounts.google.com',
  'cognition.com',
  'n8n.io',
  'zalando',
  'wispr.ai',
  'openrouter.ai',
  'anything.com',
] as const;

export const blacklistedDomains = BLACKLISTED_DOMAINS;
export const BLACKLIST = BLACKLISTED_DOMAINS;

export type BlacklistEmail = {
  from?: string | null;
  replyTo?: string | null;
  listId?: string | null;
  headers?: Record<string, string> | null;
};

function haystackOf(input: unknown): string {
  if (typeof input === 'string') return input.toLowerCase();
  if (!input || typeof input !== 'object') return '';
  const email = input as BlacklistEmail & { subject?: string | null };
  const parts = [email.from, email.replyTo, email.listId];
  if (email.headers) {
    for (const [name, value] of Object.entries(email.headers)) {
      if (name.toLowerCase() === 'list-id') parts.push(value);
    }
  }
  return parts.filter(Boolean).join(' ').toLowerCase();
}

export function isBlacklistedDomain(domain: string | null | undefined): boolean {
  if (!domain) return false;
  const value = domain.toLowerCase();
  return BLACKLISTED_DOMAINS.some((entry) => value.includes(entry));
}

export function isBlacklisted(input: unknown): boolean {
  return BLACKLISTED_DOMAINS.some((entry) => haystackOf(input).includes(entry));
}

export const isBlacklistedEmail = isBlacklisted;

export function blacklistDecision(input: unknown): { category: 'administratif'; decidedBy: 'regle'; reason: string } | null {
  if (!isBlacklisted(input)) return null;
  return { category: 'administratif', decidedBy: 'regle', reason: 'Notification automatique d’une plateforme (liste noire)' };
}

/** Alias au cas où un appelant attend une fonction nommée `blacklist`. */
export const blacklist = isBlacklisted;
