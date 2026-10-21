import { buildMessage } from '../format.mjs';

export const kind = 'google';

// Requête avec délai maximal de 10 s ; ne lève jamais (renvoie null en cas d'échec réseau).
async function call(url, init) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

const failure = (service, response) => `${service} : ${response ? `Google a répondu ${response.status}` : 'Google injoignable'}`;

export async function send(event, config) {
  const { clientId, clientSecret, refreshToken, calendarId, spreadsheetId, sheetName, documentId } = config || {};
  if (!clientId || !clientSecret || !refreshToken || !(calendarId || spreadsheetId || documentId)) {
    return { ok: false, error: 'Configuration Google incomplète' };
  }

  const lead = (event && event.lead) || {};
  const results = [];
  const wantsCalendar = Boolean(calendarId) && event.type === 'lead.created' && Boolean(lead.weddingDate);
  const wantsSheet = Boolean(spreadsheetId) && event.type === 'lead.created';
  const wantsDoc = Boolean(documentId);
  if (!wantsCalendar && !wantsSheet && !wantsDoc) return { ok: true };

  const tokenResponse = await call('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token'
    })
  });

  if (!tokenResponse || !tokenResponse.ok) {
    return { ok: false, error: 'Autorisation Google refusée : relancez la connexion Google' };
  }

  let access_token;
  try {
    ({ access_token } = await tokenResponse.json());
  } catch (error) {
    access_token = undefined;
  }
  if (!access_token) {
    return { ok: false, error: 'Autorisation Google refusée : relancez la connexion Google' };
  }
  const headers = { 'Authorization': `Bearer ${access_token}`, 'Content-Type': 'application/json' };

  if (wantsCalendar) {
    const nextDay = new Date(new Date(lead.weddingDate + 'T00:00:00Z').getTime() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const response = await call(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        id: 'nuptialead' + lead.id,
        summary: 'Demande mariage — ' + lead.coupleName,
        description: event.recap || buildMessage(event).text,
        location: lead.location || undefined,
        start: { date: lead.weddingDate },
        end: { date: nextDay },
        status: 'tentative',
        transparency: 'transparent'
      })
    });
    // 409 : l'événement existe déjà (même demande reçue deux fois) = succès.
    if (!response || (!response.ok && response.status !== 409)) results.push(failure('Agenda', response));
  }

  if (wantsSheet) {
    const range = encodeURIComponent((sheetName || 'Demandes') + '!A:K');
    const response = await call(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        values: [[event.occurredAt, lead.coupleName, lead.email ?? '', lead.phone ?? '', lead.weddingDate ?? '', lead.location ?? '', lead.guests ?? '', lead.budget ?? '', lead.source ?? '', (event.links && event.links.lead) ?? '', String(lead.message ?? '').slice(0, 500)]]
      })
    });
    if (!response || !response.ok) results.push(failure('Sheets', response));
  }

  if (wantsDoc) {
    const { title, text } = buildMessage(event);
    const when = String(event.occurredAt || '').slice(0, 16).replace('T', ' ');
    const response = await call(`https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}:batchUpdate`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        requests: [{ insertText: { endOfSegmentLocation: { segmentId: '' }, text: '\n\n— ' + title + ' (' + when + ')\n' + text + '\n' } }]
      })
    });
    if (!response || !response.ok) results.push(failure('Docs', response));
  }

  return results.length === 0 ? { ok: true } : { ok: false, error: results.join(' ; ') };
}
