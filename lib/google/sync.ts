import 'server-only';

// Google « en un clic », côté serveur : dès qu'une demande arrive, Aumatly l'écrit lui-même dans
// l'Agenda, le Sheets, les Contacts et le Docs du prestataire. Plus besoin que le connecteur
// local tourne. Ne lève jamais : une panne Google ne bloque jamais la réception d'une demande.

import { and, eq } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { destinations, leads, type Destination, type Lead, type Team } from '@/lib/db/schema';
import { decryptSecret } from './crypto';
import { googleServicesOf, isOAuthGoogle } from './destination';
import { googleCredentials } from './oauth';
import {
  appendDocEntry, appendSheetRow, callerLabel, createCalendarOption, createContact, ensureContactGroup, leadSummary, refreshAccessToken,
  type Fetch, type LeadForGoogle,
} from './api';

const baseUrl = () => (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
export const leadLink = (leadId: number) => `${baseUrl()}/dashboard/demandes/${leadId}`;

// Jetons d'accès gardés en mémoire jusqu'à 5 min avant leur expiration (jamais en base, jamais affichés).
const cache = new Map<number, { token: string; until: number }>();

/** Destinations Google « en un clic » actives de l'équipe. */
export async function googleDestinations(teamId: number): Promise<Destination[]> {
  const rows = await db.select().from(destinations).where(and(eq(destinations.teamId, teamId), eq(destinations.kind, 'google'), eq(destinations.enabled, true)));
  return rows.filter((row) => isOAuthGoogle(row.kind, row.config) && row.config.reconnect !== 'true');
}

export async function markReconnect(destination: Destination) {
  cache.delete(destination.id);
  await db.update(destinations).set({ config: { ...destination.config, reconnect: 'true' } }).where(eq(destinations.id, destination.id));
}

/** Jeton d'accès valide pour cette connexion, ou null (et la ligne passe « À reconnecter » si Google refuse). */
export async function accessTokenFor(destination: Destination, fetchImpl: Fetch = fetch): Promise<string | null> {
  const cached = cache.get(destination.id);
  if (cached && cached.until > Date.now()) return cached.token;
  const credentials = googleCredentials();
  const refreshToken = destination.config.refreshTokenEnc ? decryptSecret(destination.config.refreshTokenEnc) : null;
  if (!credentials || !refreshToken) {
    if (credentials && !refreshToken) await markReconnect(destination);
    return null;
  }
  const result = await refreshAccessToken({ ...credentials, refreshToken }, fetchImpl);
  if (!result.ok) {
    if (result.reauth) await markReconnect(destination);
    return null;
  }
  cache.set(destination.id, { token: result.accessToken, until: Date.now() + (result.expiresIn - 300) * 1000 });
  return result.accessToken;
}

export function forGoogle(lead: Lead): LeadForGoogle {
  return {
    id: lead.id, teamId: lead.teamId, coupleName: lead.coupleName, email: lead.email, phone: lead.phone, phoneE164: lead.phoneE164,
    weddingDate: lead.weddingDate, location: lead.location, guests: lead.guests, budget: lead.budget, message: lead.message, source: lead.source,
  };
}

export type SyncReport = { calendar?: boolean; sheets?: boolean; contacts?: boolean; docs?: boolean; reconnect?: boolean };

/** Écrit la demande chez Google (une seule fois par élément : rien n'est créé en double). */
export async function syncLeadToGoogle(team: Pick<Team, 'id' | 'name'>, lead: Lead, fetchImpl: Fetch = fetch): Promise<SyncReport> {
  const report: SyncReport = {};
  try {
    const targets = await googleDestinations(team.id);
    if (targets.length === 0) return report;
    const done = { ...(lead.google ?? {}) };
    const data = forGoogle(lead);
    const link = leadLink(lead.id);

    for (const destination of targets) {
      const services = googleServicesOf(destination.config);
      const token = await accessTokenFor(destination, fetchImpl);
      if (!token) { report.reconnect = true; continue; }

      if (services.includes('calendar') && lead.weddingDate && !done.eventId) {
        const result = await createCalendarOption(token, destination.config.calendarId || 'primary', data, link, fetchImpl);
        if (result.ok) { done.eventId = (result.data as { id?: string } | null)?.id ?? 'ok'; report.calendar = true; }
        else if (result.reauth) { await markReconnect(destination); report.reconnect = true; continue; }
      }
      if (services.includes('sheets') && destination.config.spreadsheetId && !done.sheetRow) {
        const result = await appendSheetRow(token, destination.config.spreadsheetId, data, link, lead.createdAt, fetchImpl);
        if (result.ok) { done.sheetRow = true; report.sheets = true; }
      }
      if (services.includes('contacts') && !done.contact && (lead.phoneE164 || lead.email)) {
        let group: string | null = destination.config.contactGroup || null;
        if (!group) {
          group = await ensureContactGroup(token, fetchImpl);
          if (group) await db.update(destinations).set({ config: { ...destination.config, contactGroup: group } }).where(eq(destinations.id, destination.id));
        }
        const result = await createContact(token, data, link, group, fetchImpl);
        if (result.ok) { done.contact = (result.data as { resourceName?: string } | null)?.resourceName ?? 'ok'; report.contacts = true; }
      }
      if (services.includes('docs') && destination.config.documentId) {
        const result = await appendDocEntry(token, destination.config.documentId, `Nouvelle demande — ${lead.coupleName} (${callerLabel(data)})`, leadSummary(data, link), fetchImpl);
        if (result.ok) report.docs = true;
      }
    }
    if (JSON.stringify(done) !== JSON.stringify(lead.google ?? {})) await db.update(leads).set({ google: done }).where(eq(leads.id, lead.id));
  } catch (error) {
    console.error('Google (synchronisation)', error instanceof Error ? error.message : 'erreur inattendue');
  }
  return report;
}
