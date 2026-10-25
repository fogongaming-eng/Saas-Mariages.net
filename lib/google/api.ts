// Appels aux API Google au nom d'un prestataire. Sans base de données ni Next.js : testable seul
// (on peut injecter `fetch`). Ne lève jamais d'erreur réseau : renvoie un résultat explicite.
// Aucun jeton ni corps de réponse Google n'est écrit dans les journaux.
//
// Références (vérifiées) :
// - Agenda : events.insert / patch / delete / list — https://developers.google.com/workspace/calendar/api/v3/reference/events
//   (identifiant d'événement : caractères a-v et 0-9, 5 à 1024 caractères)
// - Sheets : spreadsheets.values.append / update — autorisation drive.file (fichiers créés par Aumatly)
// - Docs : documents.batchUpdate (insertText en fin de document)
// - Gmail : users.messages.list (q=…), users.messages.get (format=raw), users.messages.send (raw + threadId)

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

/** Jeton d'accès (1 h) obtenu avec le jeton durable. `reauth` : le prestataire doit relier Google à nouveau. */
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
  weddingDate: string | null; location: string | null; guests: number | null; budget: number | null; message: string | null;
  source: string; status?: string;
};

export const SOURCE_LABELS: Record<string, string> = { mariages_net: 'Mariages.net', email: 'E-mail', manuel: 'Saisie', import: 'Import', exemple: 'Exemple' };
export const STATUS_LABELS: Record<string, string> = { nouveau: 'Nouveau', repondu: 'Répondu', rdv: 'Rendez-vous', devis: 'Devis envoyé', gagne: 'Signé', perdu: 'Perdu' };

const frenchDate = (day: string | null) => (day ? new Date(`${day}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : null);

/** Ligne grise affichée sous le numéro qui appelle : « Mariages.net · 14 juin 2027 · Lyon ». */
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

// ── Agenda ───────────────────────────────────────────────────────────────────────────────────

/** Identifiant d'événement stable (a-v, 0-9) : jamais deux options pour une même demande. */
export const calendarEventId = (lead: Pick<LeadForGoogle, 'id' | 'teamId'>) => `aumat${lead.teamId}v${lead.id}`;

const nextDay = (day: string) => new Date(new Date(`${day}T00:00:00Z`).getTime() + 86_400_000).toISOString().slice(0, 10);

/** Minuit à Paris pour une date AAAA-MM-JJ, au format RFC 3339 (gère l'heure d'été). */
export function parisMidnight(day: string): string {
  const probe = new Date(`${day}T12:00:00Z`);
  const offset = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Paris', timeZoneName: 'longOffset' })
    .formatToParts(probe).find((part) => part.type === 'timeZoneName')?.value.replace('GMT', '') || '+00:00';
  return `${day}T00:00:00${offset}`;
}

export async function createCalendarOption(accessToken: string, calendarId: string, lead: LeadForGoogle, link: string, fetchImpl: Fetch = fetch) {
  if (!lead.weddingDate) return { ok: false as const, status: 0, reauth: false, skipped: true };
  const result = await call<{ id?: string }>(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`, json(accessToken, 'POST', {
    id: calendarEventId(lead),
    summary: `Option — ${lead.coupleName}`,
    description: leadSummary(lead, link),
    location: lead.location || undefined,
    start: { date: lead.weddingDate },
    end: { date: nextDay(lead.weddingDate) },
    status: 'tentative',
    transparency: 'transparent', // n'occupe pas la journée tant que rien n'est signé
    source: { title: 'Ouvrir dans Aumatly', url: link },
  }), fetchImpl);
  // 409 : l'option existe déjà (demande reçue deux fois) : rien à refaire.
  if (!result.ok && result.status === 409) return { ok: true as const, status: 409, data: { id: calendarEventId(lead) } };
  return result;
}

/** Demande signée : l'option devient un événement confirmé qui occupe la journée. */
export async function confirmCalendarEvent(accessToken: string, calendarId: string, eventId: string, coupleName: string, fetchImpl: Fetch = fetch) {
  return call(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    json(accessToken, 'PATCH', { summary: `Mariage — ${coupleName}`, status: 'confirmed', transparency: 'opaque' }), fetchImpl);
}

/** Demande perdue : la date est libérée (410 = déjà supprimé, considéré comme fait). */
export async function deleteCalendarEvent(accessToken: string, calendarId: string, eventId: string, fetchImpl: Fetch = fetch) {
  const result = await call(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`, json(accessToken, 'DELETE'), fetchImpl);
  return !result.ok && (result.status === 404 || result.status === 410) ? { ok: true as const, status: result.status, data: null } : result;
}

type CalendarEvent = { id?: string; summary?: string; status?: string; transparency?: string; eventType?: string; start?: { date?: string; dateTime?: string }; end?: { date?: string; dateTime?: string } };

/** Ce qui occupe déjà ce jour dans l'agenda (journées entières et longs créneaux), hors options d'Aumatly. */
export async function busyOnDay(accessToken: string, calendarId: string, day: string, fetchImpl: Fetch = fetch): Promise<{ ok: boolean; titles: string[] }> {
  const params = new URLSearchParams({ timeMin: parisMidnight(day), timeMax: parisMidnight(nextDay(day)), singleEvents: 'true', maxResults: '50', orderBy: 'startTime' });
  const result = await call<{ items?: CalendarEvent[] }>(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?${params}`, json(accessToken, 'GET'), fetchImpl);
  if (!result.ok) return { ok: false, titles: [] };
  const titles = (result.data?.items ?? []).filter((event) => {
    if (event.status === 'cancelled' || event.id?.startsWith('aumat')) return false;
    if (event.eventType && !['default', 'fromGmail'].includes(event.eventType)) return false; // lieu de travail, concentration…
    if (event.start?.date) return true; // journée entière
    const start = Date.parse(event.start?.dateTime ?? '');
    const end = Date.parse(event.end?.dateTime ?? '');
    return Number.isFinite(start) && Number.isFinite(end) && end - start >= 5 * 3_600_000; // 5 h ou plus
  }).map((event) => (event.summary ?? 'Événement sans titre').slice(0, 120));
  return { ok: true, titles };
}

/** Un titre d'agenda qui ressemble à une prestation déjà réservée (et pas à un anniversaire, par exemple). */
export const looksLikeBooking = (title: string) => /mariage|wedding|r[ée]serv|prestation|option|[ée]v[ée]nement|shooting|reportage|c[ée]r[ée]monie|soir[ée]e|contrat|sign[ée]/i.test(title);

// ── Tableur de suivi ─────────────────────────────────────────────────────────────────────────

export const SHEET_TAB = 'Demandes';
export const SHEET_HEADERS = ['Reçue le', 'Couple', 'E-mail', 'Téléphone', 'Date du mariage', 'Lieu', 'Invités', 'Budget', 'Source', 'Lien', 'Message', 'Statut'];

export async function appendSheetRow(accessToken: string, spreadsheetId: string, lead: LeadForGoogle, link: string, receivedAt: Date, fetchImpl: Fetch = fetch) {
  const range = encodeURIComponent(`${SHEET_TAB}!A:L`);
  const result = await call<{ updates?: { updatedRange?: string } }>(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${range}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, json(accessToken, 'POST', {
    values: [[
      receivedAt.toISOString().slice(0, 16).replace('T', ' '), lead.coupleName, lead.email ?? '', lead.phoneE164 ? formatPhone(lead.phoneE164) : lead.phone ?? '',
      lead.weddingDate ?? '', lead.location ?? '', lead.guests ?? '', lead.budget ?? '', SOURCE_LABELS[lead.source] ?? lead.source, link, (lead.message ?? '').slice(0, 500),
      STATUS_LABELS[lead.status ?? 'nouveau'] ?? '',
    ]],
  }), fetchImpl);
  // « Demandes!A7:L7 » → ligne 7 : gardée pour mettre le statut à jour ensuite.
  const row = result.ok ? Number(result.data?.updates?.updatedRange?.match(/![A-Z]+(\d+)/)?.[1]) || null : null;
  return { ...result, row };
}

export async function updateSheetStatus(accessToken: string, spreadsheetId: string, row: number, status: string, fetchImpl: Fetch = fetch) {
  const range = encodeURIComponent(`${SHEET_TAB}!L${row}`);
  return call(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${range}?valueInputOption=RAW`, json(accessToken, 'PUT', {
    values: [[STATUS_LABELS[status] ?? status]],
  }), fetchImpl);
}

// ── Journal (Docs) ───────────────────────────────────────────────────────────────────────────

export async function appendDocEntry(accessToken: string, documentId: string, title: string, text: string, fetchImpl: Fetch = fetch) {
  return call(`https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}:batchUpdate`, json(accessToken, 'POST', {
    requests: [{ insertText: { endOfSegmentLocation: { segmentId: '' }, text: `\n\n— ${title}\n${text}\n` } }],
  }), fetchImpl);
}

// ── Gmail : lecture des seules demandes Mariages.net, envoi des réponses validées ─────────────

/** Seuls les e-mails envoyés par Mariages.net sont demandés à Google (filtre appliqué chez Google). */
export function gmailQuery(afterEpochSeconds: number | null): string {
  return ['from:(mariages.net)', afterEpochSeconds ? `after:${afterEpochSeconds}` : 'newer_than:14d'].join(' ');
}

export async function listGmailMessages(accessToken: string, query: string, fetchImpl: Fetch = fetch) {
  return call<{ messages?: { id: string; threadId?: string }[] }>(`https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=25&q=${encodeURIComponent(query)}`, json(accessToken, 'GET'), fetchImpl);
}

export async function getGmailRaw(accessToken: string, id: string, fetchImpl: Fetch = fetch) {
  return call<{ raw?: string; internalDate?: string; threadId?: string }>(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=raw`, json(accessToken, 'GET'), fetchImpl);
}

/**
 * Envoie un e-mail déjà composé (RFC 2822) depuis la boîte du prestataire. Avec `threadId` et les
 * en-têtes In-Reply-To / References, Gmail le range dans la même conversation que la demande.
 */
export async function sendGmailRaw(accessToken: string, rfc822: Buffer, threadId: string | null, fetchImpl: Fetch = fetch) {
  return call<{ id?: string; threadId?: string }>('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', json(accessToken, 'POST', {
    raw: rfc822.toString('base64url'),
    ...(threadId ? { threadId } : {}),
  }), fetchImpl);
}
