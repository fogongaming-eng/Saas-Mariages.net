import 'server-only';

// Google « en un clic », côté serveur : dès qu'une demande arrive, Aumatly l'écrit lui-même dans
// l'Agenda, le tableur et le journal du prestataire, et vérifie si la date est déjà prise. Quand le
// statut change, l'option d'agenda est confirmée (signé) ou retirée (perdu) et le tableur est mis à
// jour. Aucun logiciel à laisser ouvert. Ne lève jamais : une panne Google ne bloque rien.

import { and, eq } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { blockedDates, destinations, leads, type Destination, type Lead, type LeadGoogle, type Team } from '@/lib/db/schema';
import { decryptSecret } from './crypto';
import { googleServicesOf, isOAuthGoogle } from './destination';
import { googleCredentials } from './oauth';
import type { GoogleService } from './services';
import {
  appendDocEntry, appendSheetRow, busyOnDay, callerLabel, confirmCalendarEvent, createCalendarOption, deleteCalendarEvent, leadSummary,
  looksLikeBooking, refreshAccessToken, updateSheetStatus, type Fetch, type LeadForGoogle,
} from './api';

const baseUrl = () => (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
export const leadLink = (leadId: number) => `${baseUrl()}/dashboard/demandes/${leadId}`;

// Jetons d'accès gardés en mémoire jusqu'à 5 min avant leur expiration (jamais en base, jamais affichés).
const cache = new Map<number, { token: string; until: number }>();

/** Comptes Google reliés et utilisables de l'équipe. */
export async function googleDestinations(teamId: number): Promise<Destination[]> {
  const rows = await db.select().from(destinations).where(and(eq(destinations.teamId, teamId), eq(destinations.kind, 'google'), eq(destinations.enabled, true)));
  return rows.filter((row) => isOAuthGoogle(row.kind, row.config) && row.config.reconnect !== 'true');
}

/** Premier compte relié qui donne accès à ce service (ou null). */
export async function googleFor(teamId: number, service: GoogleService) {
  return (await googleDestinations(teamId)).find((row) => googleServicesOf(row.config).includes(service)) ?? null;
}

export async function markReconnect(destination: Destination) {
  cache.delete(destination.id);
  const [fresh] = await db.select().from(destinations).where(eq(destinations.id, destination.id)).limit(1);
  if (fresh) await db.update(destinations).set({ config: { ...fresh.config, reconnect: 'true' } }).where(eq(destinations.id, destination.id));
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
    weddingDate: lead.weddingDate, location: lead.location, guests: lead.guests, budget: lead.budget, message: lead.message,
    source: lead.source, status: lead.status,
  };
}

export type SyncReport = { calendar?: boolean; sheets?: boolean; docs?: boolean; conflict?: boolean; busy?: string[]; reconnect?: boolean };

async function saveGoogle(leadId: number, before: LeadGoogle, after: LeadGoogle, extra: Partial<Lead> = {}) {
  if (JSON.stringify(before) === JSON.stringify(after) && Object.keys(extra).length === 0) return;
  await db.update(leads).set({ google: after, ...extra }).where(eq(leads.id, leadId));
}

/**
 * Nouvelle demande : date déjà prise ? option dans l'agenda, ligne dans le tableur, entrée au journal.
 * Rien n'est créé deux fois. Renvoie ce qui a été fait (et si la date est en conflit).
 */
export async function syncLeadToGoogle(team: Pick<Team, 'id' | 'name'>, lead: Lead, fetchImpl: Fetch = fetch, opts: { journal?: boolean } = {}): Promise<SyncReport> {
  const report: SyncReport = {};
  try {
    const targets = await googleDestinations(team.id);
    if (targets.length === 0) return report;
    const before = { ...(lead.google ?? {}) };
    const done: LeadGoogle = { ...before };
    const data = forGoogle(lead);
    const link = leadLink(lead.id);
    let conflict = false;

    for (const destination of targets) {
      const services = googleServicesOf(destination.config);
      const token = await accessTokenFor(destination, fetchImpl);
      if (!token) { report.reconnect = true; continue; }
      const calendarId = destination.config.calendarId || 'primary';

      if (services.includes('calendar') && lead.weddingDate) {
        // 1. La date est-elle déjà prise dans l'agenda du prestataire ?
        if (!done.busy) {
          const busy = await busyOnDay(token, calendarId, lead.weddingDate, fetchImpl);
          if (busy.ok) {
            done.busy = busy.titles;
            if (busy.titles.some(looksLikeBooking)) conflict = true;
          }
        }
        // 2. Option posée sur la date (provisoire, n'occupe pas la journée).
        if (!done.eventId) {
          const result = await createCalendarOption(token, calendarId, data, link, fetchImpl);
          if (result.ok) { done.eventId = (result.data as { id?: string } | null)?.id ?? ''; done.calendarId = calendarId; report.calendar = true; }
          else if (result.reauth) { await markReconnect(destination); report.reconnect = true; continue; }
        }
      }
      if (services.includes('sheets') && destination.config.spreadsheetId && !done.sheetRow) {
        const result = await appendSheetRow(token, destination.config.spreadsheetId, data, link, lead.createdAt, fetchImpl);
        if (result.ok) { done.sheetRow = result.row ?? true; report.sheets = true; }
      }
      if (services.includes('docs') && destination.config.documentId && opts.journal !== false) {
        const result = await appendDocEntry(token, destination.config.documentId, `Nouvelle demande — ${lead.coupleName} (${callerLabel(data)})`, leadSummary(data, link), fetchImpl);
        if (result.ok) report.docs = true;
      }
    }
    report.busy = done.busy;
    report.conflict = conflict;
    await saveGoogle(lead.id, before, done, conflict && !lead.dateConflict ? { dateConflict: true } : {});
  } catch (error) {
    console.error('Google (synchronisation)', error instanceof Error ? error.message : 'erreur inattendue');
  }
  return report;
}

/**
 * Statut changé : signé → l'option devient « Mariage — … » et bloque la journée (et la date est ajoutée
 * aux dates réservées d'Aumatly) ; perdu → l'option est retirée ; dans tous les cas le tableur suit.
 */
export async function syncStatusToGoogle(team: Pick<Team, 'id'>, lead: Lead, status: Lead['status'], fetchImpl: Fetch = fetch) {
  try {
    if (status === 'gagne' && lead.weddingDate) {
      await db.insert(blockedDates).values({ teamId: team.id, day: lead.weddingDate, note: `Mariage ${lead.coupleName}`.slice(0, 120) }).onConflictDoNothing();
    }
    const targets = await googleDestinations(team.id);
    if (targets.length === 0) return;
    const google = lead.google ?? {};
    const after: LeadGoogle = { ...google };
    for (const destination of targets) {
      const services = googleServicesOf(destination.config);
      const token = await accessTokenFor(destination, fetchImpl);
      if (!token) continue;
      if (services.includes('calendar') && google.eventId) {
        const calendarId = google.calendarId || destination.config.calendarId || 'primary';
        if (status === 'gagne') await confirmCalendarEvent(token, calendarId, google.eventId, lead.coupleName, fetchImpl);
        if (status === 'perdu') {
          const result = await deleteCalendarEvent(token, calendarId, google.eventId, fetchImpl);
          if (result.ok) delete after.eventId;
        }
      }
      if (services.includes('sheets') && destination.config.spreadsheetId && typeof google.sheetRow === 'number') {
        await updateSheetStatus(token, destination.config.spreadsheetId, google.sheetRow, status, fetchImpl);
      }
    }
    await saveGoogle(lead.id, google, after);
  } catch (error) {
    console.error('Google (statut)', error instanceof Error ? error.message : 'erreur inattendue');
  }
}

/** Demande supprimée : son option d'agenda est retirée (la date redevient libre). Ne lève jamais. */
export async function removeLeadFromGoogle(team: Pick<Team, 'id'>, lead: Lead, fetchImpl: Fetch = fetch) {
  try {
    const google = lead.google ?? {};
    if (!google.eventId) return;
    for (const destination of await googleDestinations(team.id)) {
      if (!googleServicesOf(destination.config).includes('calendar')) continue;
      const token = await accessTokenFor(destination, fetchImpl);
      if (token) await deleteCalendarEvent(token, google.calendarId || destination.config.calendarId || 'primary', google.eventId, fetchImpl);
    }
  } catch (error) {
    console.error('Google (suppression)', error instanceof Error ? error.message : 'erreur inattendue');
  }
}
