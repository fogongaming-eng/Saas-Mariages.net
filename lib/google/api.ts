// Appels aux API Google au nom d'un prestataire. Sans base de données ni Next.js : testable seul
// (on peut injecter `fetch`). Ne lève jamais d'erreur réseau : renvoie un résultat explicite.
// Aucun jeton ni corps de réponse Google n'est écrit dans les journaux.

import { formatPhone } from '@/lib/phone';

export type Fetch = typeof fetch;

const TOKEN_URL = 'https://oauth2.googleapis.com/token';

export type GoogleCall<T = unknown> = { ok: true; status: number; data: T } | { ok: false; status: number; reauth: boolean };

async function call<T>(url: string, init: RequestInit, fetchImpl: Fetch): Promise<GoogleCall<T>> {
  try {
    const response = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(15_000) });
    if (!response.ok) return { ok: false, status: response.status, reauth: response.status === 401 };
    const data = response.status === 204 ? (null as T) : ((await response.json().catch(() => null)) as T);
    return { ok: true, status: response.status, data };
  } catch {
    return { ok: false, status: 0, reauth: false };
  }
}

/** Jeton d'accès (1 h) obtenu avec le jeton durable. `reauth` : le prestataire doit reconnecter Google. */
export async function refreshAccessToken(
  p: { clientId: string; clientSecret: string; refreshToken: string },
  fetchImpl: Fetch = fetch,
): Promise<{ ok: true; accessToken: string; expiresIn: number } | { ok: false; reauth: boolean }> {
  try {
    const response = await fetchImpl(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: p.clientId, client_secret: p.clientSecret, refresh_token: p.refreshToken, grant_type: 'refresh_token' }),
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await response.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
    if (!response.ok || !data.access_token) return { ok: false, reauth: data.error === 'invalid_grant' || response.status === 400 || response.status === 401 };
    return { ok: true, accessToken: data.access_token, expiresIn: data.expires_in ?? 3600 };
  } catch {
    return { ok: false, reauth: false };
  }
}

const json = (accessToken: string, method: string, body?: unknown): RequestInit => ({
  method,
  headers: { authorization: `Bearer ${accessToken}`, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
  body: body === undefined ? undefined : JSON.stringify(body),
});

export type LeadForGoogle = {
  id: number; teamId: number; coupleName: string; email: string | null; phone: string | null; phoneE164: string | null;
  weddingDate: string | null; location: string | null; guests: number | null; budget: number | null; message: string | null; source: string;
};

export const SOURCE_LABELS: Record<string, string> = { mariages_net: 'Mariages.net', email: 'E-mail', manuel: 'Saisie', import: 'Import', exemple: 'Exemple' };

const frenchDate = (day: string | null) => (day ? new Date(`${day}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : null);

/** Ligne grise affichée sous le nom (contact, appel) : « Mariages.net · 14 juin 2027 · Lyon ». */
export function callerLabel(lead: Pick<LeadForGoogle, 'source' | 'weddingDate' | 'location'>): string {
  return [SOURCE_LABELS[lead.source] ?? 'Aumatly', frenchDate(lead.weddingDate), lead.location].filter(Boolean).join(' · ');
}

export function leadSummary(lead: LeadForGoogle, link: string): string {
  return [
    `Demande ${SOURCE_LABELS[lead.source] ?? ''}`.trim(),
    lead.weddingDate && `Date : ${frenchDate(lead.weddingDate)}`,
    lead.location && `Lieu : ${lead.location}`,
    lead.guests && `Invités : ${lead.guests}`,
    lead.budget && `Budget : ${lead.budget.toLocaleString('fr-FR')} €`,
    lead.phoneE164 && `Téléphone : ${formatPhone(lead.phoneE164)}`,
    lead.email && `E-mail : ${lead.email}`,
    lead.message && `\n« ${lead.message.slice(0, 600)}${lead.message.length > 600 ? '…' : ''} »`,
    `\nToute l’offre et la conversation : ${link}`,
  ].filter(Boolean).join('\n');
}

/** Identifiant d'événement stable (caractères a-v et 0-9 exigés par Google) : jamais deux options pour une demande. */
export const calendarEventId = (lead: Pick<LeadForGoogle, 'id' | 'teamId'>) => `aumat${lead.teamId}v${lead.id}`;

export async function createCalendarOption(accessToken: string, calendarId: string, lead: LeadForGoogle, link: string, fetchImpl: Fetch = fetch) {
  if (!lead.weddingDate) return { ok: false as const, status: 0, reauth: false, skipped: true };
  const next = new Date(new Date(`${lead.weddingDate}T00:00:00Z`).getTime() + 86_400_000).toISOString().slice(0, 10);
  const result = await call<{ id?: string }>(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`, json(accessToken, 'POST', {
    id: calendarEventId(lead),
    summary: `Option — ${lead.coupleName}`,
    description: leadSummary(lead, link),
    location: lead.location || undefined,
    start: { date: lead.weddingDate },
    end: { date: next },
    status: 'tentative',
    transparency: 'transparent', // n'occupe pas la journée tant que rien n'est signé
    source: { title: 'Ouvrir dans Aumatly', url: link },
  }), fetchImpl);
  // 409 : l'option existe déjà (demande reçue deux fois) : rien à refaire.
  if (!result.ok && result.status === 409) return { ok: true as const, status: 409, data: { id: calendarEventId(lead) } };
  return result;
}

export const SHEET_TAB = 'Demandes';

export async function appendSheetRow(accessToken: string, spreadsheetId: string, lead: LeadForGoogle, link: string, receivedAt: Date, fetchImpl: Fetch = fetch) {
  const range = encodeURIComponent(`${SHEET_TAB}!A:K`);
  return call(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${range}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, json(accessToken, 'POST', {
    values: [[
      receivedAt.toISOString().slice(0, 16).replace('T', ' '), lead.coupleName, lead.email ?? '', lead.phoneE164 ? formatPhone(lead.phoneE164) : lead.phone ?? '',
      lead.weddingDate ?? '', lead.location ?? '', lead.guests ?? '', lead.budget ?? '', SOURCE_LABELS[lead.source] ?? lead.source, link, (lead.message ?? '').slice(0, 500),
    ]],
  }), fetchImpl);
}

export async function appendDocEntry(accessToken: string, documentId: string, title: string, text: string, fetchImpl: Fetch = fetch) {
  return call(`https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}:batchUpdate`, json(accessToken, 'POST', {
    requests: [{ insertText: { endOfSegmentLocation: { segmentId: '' }, text: `\n\n— ${title}\n${text}\n` } }],
  }), fetchImpl);
}

/** Groupe « Aumatly » dans Google Contacts (créé une fois). */
export async function ensureContactGroup(accessToken: string, fetchImpl: Fetch = fetch): Promise<string | null> {
  const created = await call<{ resourceName?: string }>('https://people.googleapis.com/v1/contactGroups', json(accessToken, 'POST', { contactGroup: { name: 'Aumatly' } }), fetchImpl);
  if (created.ok && created.data?.resourceName) return created.data.resourceName;
  // 409 : le groupe existe déjà (ex. reconnexion) : on le retrouve.
  const list = await call<{ contactGroups?: { resourceName: string; name?: string }[] }>('https://people.googleapis.com/v1/contactGroups?pageSize=200', json(accessToken, 'GET'), fetchImpl);
  return list.ok ? list.data?.contactGroups?.find((group) => group.name === 'Aumatly')?.resourceName ?? null : null;
}

/**
 * Fiche contact du couple : son nom s'affiche sur l'écran d'appel du téléphone du prestataire
 * (contacts Google synchronisés sur Android et iPhone). Le lien ouvre toute l'offre dans Aumatly.
 */
export async function createContact(accessToken: string, lead: LeadForGoogle, link: string, groupResourceName: string | null, fetchImpl: Fetch = fetch) {
  if (!lead.phoneE164 && !lead.email) return { ok: false as const, status: 0, reauth: false, skipped: true };
  return call<{ resourceName?: string }>('https://people.googleapis.com/v1/people:createContact?personFields=names', json(accessToken, 'POST', {
    names: [{ givenName: lead.coupleName.slice(0, 120), familyName: `(${SOURCE_LABELS[lead.source] ?? 'Aumatly'})` }],
    phoneNumbers: lead.phoneE164 ? [{ value: lead.phoneE164, type: 'mobile' }] : undefined,
    emailAddresses: lead.email ? [{ value: lead.email }] : undefined,
    organizations: [{ name: callerLabel(lead), title: 'Mariage' }],
    biographies: [{ value: leadSummary(lead, link), contentType: 'TEXT_PLAIN' }],
    urls: [{ value: link, type: 'Aumatly' }],
    memberships: groupResourceName ? [{ contactGroupMembership: { contactGroupResourceName: groupResourceName } }] : undefined,
  }), fetchImpl);
}

// ── Gmail : lecture seule des demandes Mariages.net ───────────────────────────────────────────

/** Seuls les e-mails envoyés par Mariages.net sont demandés à Google (filtre côté Google). */
export function gmailQuery(afterEpochSeconds: number | null): string {
  return ['from:(mariages.net)', afterEpochSeconds ? `after:${afterEpochSeconds}` : 'newer_than:14d'].join(' ');
}

export async function listGmailMessages(accessToken: string, query: string, fetchImpl: Fetch = fetch) {
  return call<{ messages?: { id: string }[] }>(`https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=25&q=${encodeURIComponent(query)}`, json(accessToken, 'GET'), fetchImpl);
}

export async function getGmailRaw(accessToken: string, id: string, fetchImpl: Fetch = fetch) {
  return call<{ raw?: string; internalDate?: string }>(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=raw`, json(accessToken, 'GET'), fetchImpl);
}
