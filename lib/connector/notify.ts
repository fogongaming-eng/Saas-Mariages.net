import 'server-only';

import { randomUUID } from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { destinations, notifications, type Lead, type Team } from '@/lib/db/schema';
import { connectorConfig, isOAuthGoogle } from '@/lib/google/destination';
import { buildRecap } from './recap';
import { dispatchEvent } from './dispatch';
import { botConfig } from './bots';
import { accessTokenFor, googleDestinations } from '@/lib/google/sync';
import { googleServicesOf } from '@/lib/google/destination';
import { appendDocEntry } from '@/lib/google/api';

export type ConnectorEventType = 'lead.created' | 'message.received' | 'draft.ready' | 'reply.sent' | 'followup.due';
export type ReportEventType = 'report.ready';

const TITLES: Record<ConnectorEventType, string> = {
  'lead.created': 'Nouvelle demande',
  'message.received': 'Nouveau message',
  'draft.ready': 'Réponse prête',
  'reply.sent': 'Réponse envoyée',
  'followup.due': 'Relance à faire',
};

/**
 * Les événements partent directement du serveur (lib/connector/dispatch.ts). Le connecteur autonome
 * (connector/) reste utilisable en le désignant explicitement : CONNECTOR_MODE=externe.
 */
const externalConnector = () => process.env.CONNECTOR_MODE === 'externe' && Boolean(process.env.CONNECTOR_SECRET);

export async function connectorOnline(): Promise<boolean> {
  if (!externalConnector()) return true;
  const url = (process.env.CONNECTOR_URL || 'http://localhost:4710').replace(/\/$/, '');
  try {
    const response = await fetch(`${url}/v1/health`, { signal: AbortSignal.timeout(1500), cache: 'no-store' });
    return response.ok;
  } catch {
    return false;
  }
}

export function connectorConfigured(): boolean {
  return true;
}

function baseUrl(): string {
  return (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
}

export type ConnectorResult = { id: number; kind: string; ok: boolean; error?: string };

type EventDestination = { id: number; kind: string; config: Record<string, string> };

/** Les destinations Google « en un clic » sont déchiffrées ici, au dernier moment, et jamais ailleurs. */
function withConnectorConfigs(event: unknown): { event: unknown; broken: number[] } {
  const record = event as { type?: string; destinations?: EventDestination[] };
  if (!Array.isArray(record?.destinations)) return { event, broken: [] };
  const broken: number[] = [];
  const mapped = record.destinations.map((destination) => {
    const resolved = connectorConfig(destination.kind, destination.config);
    if (resolved.broken) broken.push(destination.id);
    return { ...destination, config: botConfig(destination.kind, resolved.config, record.type ?? '') };
  });
  return { event: { ...record, destinations: mapped }, broken };
}

/** Google a refusé le jeton (révoqué, expiré) ou il est illisible : la ligne passe en « À reconnecter ». */
async function flagGoogleReconnect(results: ConnectorResult[], broken: number[]) {
  const ids = new Set(broken);
  for (const result of results) {
    if (result.kind === 'google' && !result.ok && /Autorisation Google refusée|Configuration Google incomplète/.test(result.error ?? '')) ids.add(result.id);
  }
  for (const id of ids) {
    const [row] = await db.select().from(destinations).where(eq(destinations.id, id)).limit(1);
    if (row && isOAuthGoogle(row.kind, row.config) && row.config.reconnect !== 'true') {
      await db.update(destinations).set({ config: { ...row.config, reconnect: 'true' } }).where(eq(destinations.id, id));
    }
  }
}

/** Envoie un événement aux destinations (directement, ou via le connecteur autonome) ; résultat par destination. */
export async function postToConnector(event: unknown): Promise<{ ok: true; results: ConnectorResult[] } | { ok: false; error: string }> {
  try {
    const prepared = withConnectorConfigs(event);
    let results: ConnectorResult[];
    if (externalConnector()) {
      const url = (process.env.CONNECTOR_URL || 'http://localhost:4710').replace(/\/$/, '');
      const response = await fetch(`${url}/v1/events`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-connector-secret': process.env.CONNECTOR_SECRET! },
        body: JSON.stringify(prepared.event),
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) return { ok: false, error: `Le connecteur a répondu ${response.status}.` };
      results = ((await response.json()) as { results?: ConnectorResult[] }).results ?? [];
    } else {
      results = await dispatchEvent(prepared.event as Parameters<typeof dispatchEvent>[0]);
    }
    await flagGoogleReconnect(results, prepared.broken).catch(() => undefined);
    return { ok: true, results };
  } catch {
    return { ok: false, error: externalConnector() ? 'Connecteur injoignable : lancez « npm run connecteur ».' : 'Envoi impossible pour le moment. Réessayez.' };
  }
}

/** Message de test vers une seule destination. */
export async function sendTestEvent(team: Team, destination: { id: number; kind: string; config: Record<string, string> }) {
  const base = baseUrl();
  const lead = { id: 0, coupleName: 'Léa & Thomas (test)', email: null, phone: null, weddingDate: '2027-06-14', location: 'Lyon', guests: 100, budget: 2500, message: 'Ceci est un message de test envoyé par Aumatly.', source: 'manuel', dateConflict: false };
  return postToConnector({
    id: `evt_test_${randomUUID()}`, type: 'lead.created', occurredAt: new Date().toISOString(), teamName: team.name, lead,
    recap: buildRecap(lead), links: { lead: `${base}/dashboard/demandes`, generateReply: `${base}/dashboard/notifications`, notifications: `${base}/dashboard/notifications` },
    draft: null, destinations: [{ id: destination.id, kind: destination.kind, config: destination.config }],
  });
}

/** Crée (ou met à jour) la notification « À traiter » d'une demande. */
export async function upsertNotification(team: Team, lead: Lead, type: ConnectorEventType, extra?: string) {
  const title = `${TITLES[type]} — ${lead.coupleName}`.slice(0, 200);
  const body = [buildRecap(lead), extra].filter(Boolean).join('\n\n');
  const existing = (await db.select().from(notifications)
    .where(and(eq(notifications.teamId, team.id), eq(notifications.leadId, lead.id), eq(notifications.status, 'open')))
    .orderBy(desc(notifications.createdAt)).limit(1))[0];
  if (existing && type !== 'followup.due' && existing.type !== 'followup') {
    await db.update(notifications).set({ title, body, type: type.split('.')[0], updatedAt: new Date() }).where(eq(notifications.id, existing.id));
    return;
  }
  if (existing && existing.type === 'followup' && type === 'followup.due') return; // une seule relance en attente
  await db.insert(notifications).values({ teamId: team.id, leadId: lead.id, type: type.split('.')[0], title, body });
}

/** Clôture les notifications ouvertes d'une demande (réponse envoyée). */
export async function resolveNotifications(teamId: number, leadId: number) {
  await db.update(notifications).set({ status: 'done', updatedAt: new Date() })
    .where(and(eq(notifications.teamId, teamId), eq(notifications.leadId, leadId), eq(notifications.status, 'open')));
}

/**
 * Prévient les destinations du professionnel via le connecteur. Ne lève jamais : une panne du
 * connecteur ne doit jamais bloquer la réception d'une demande ni l'envoi d'une réponse.
 */
export async function emitLeadEvent(team: Team, lead: Lead, type: ConnectorEventType, extra?: { draft?: { subject: string; body: string; plan?: string[] } | null; note?: string }) {
  try {
    if (type === 'followup.due' && lead.nextFollowUpAt) {
      // Une seule alerte par échéance de relance, même si le professionnel l'a fermée (✕).
      const last = (await db.select({ createdAt: notifications.createdAt }).from(notifications)
        .where(and(eq(notifications.leadId, lead.id), eq(notifications.type, 'followup'))).orderBy(desc(notifications.createdAt)).limit(1))[0];
      if (last && last.createdAt >= lead.nextFollowUpAt) return { sent: false as const, reason: 'already_notified' as const };
    }
    if (type !== 'reply.sent') {
      const plan = extra?.draft?.plan?.length ? `Plan de réponse :\n${extra.draft.plan.map((step, index) => `${index + 1}. ${step}`).join('\n')}` : undefined;
      const note = extra?.note ? `Message du couple :\n« ${extra.note.slice(0, 500)}${extra.note.length > 500 ? '…' : ''} »` : undefined;
      await upsertNotification(team, lead, type, [note, plan].filter(Boolean).join('\n\n') || undefined);
    } else {
      await resolveNotifications(team.id, lead.id);
    }
    if (!connectorConfigured()) return { sent: false as const, reason: 'not_configured' as const };
    // Google « en un clic » est traité directement par le serveur (lib/google/sync.ts) : pas de doublon.
    const targets = (await db.select().from(destinations).where(and(eq(destinations.teamId, team.id), eq(destinations.enabled, true))))
      .filter((target) => !isOAuthGoogle(target.kind, target.config));
    if (targets.length === 0) return { sent: false as const, reason: 'no_destination' as const };
    const base = baseUrl();
    const event = {
      id: `evt_${randomUUID()}`,
      type,
      occurredAt: new Date().toISOString(),
      teamName: team.name,
      lead: {
        id: lead.id, coupleName: lead.coupleName, email: lead.email, phone: lead.phone, weddingDate: lead.weddingDate,
        location: lead.location, guests: lead.guests, budget: lead.budget, message: lead.message, source: lead.source, dateConflict: lead.dateConflict,
      },
      recap: extra?.note ? `${buildRecap(lead)}\n\nMessage du couple :\n« ${extra.note.slice(0, 600)} »` : buildRecap(lead),
      links: { lead: `${base}/dashboard/demandes/${lead.id}`, generateReply: `${base}/dashboard/demandes/${lead.id}?ia=1`, notifications: `${base}/dashboard/notifications` },
      draft: extra?.draft ?? null,
      destinations: targets.map((target) => ({ id: target.id, kind: target.kind, config: target.config })),
    };
    const result = await postToConnector(event);
    return result.ok ? { sent: true as const } : { sent: false as const, reason: 'error' as const };
  } catch (error) {
    console.error('Connecteur', error instanceof Error ? error.message : error);
    return { sent: false as const, reason: 'error' as const };
  }
}

/** Partage un rapport (récapitulatif, diagnostic, critères) avec les destinations du professionnel. Ne lève jamais. */
export async function emitReportEvent(team: Team, text: string) {
  try {
    await appendReportToGoogleDocs(team.id, text);
    if (!connectorConfigured()) return;
    const targets = (await db.select().from(destinations).where(and(eq(destinations.teamId, team.id), eq(destinations.enabled, true))))
      .filter((target) => !isOAuthGoogle(target.kind, target.config));
    if (targets.length === 0) return;
    await postToConnector({
      id: `evt_${randomUUID()}`, type: 'report.ready' satisfies ReportEventType, occurredAt: new Date().toISOString(), teamName: team.name,
      lead: { id: 0, coupleName: 'Rapport', email: null, phone: null, weddingDate: null, location: null, guests: null, budget: null, message: null, source: 'rapport', dateConflict: false },
      recap: text, links: { notifications: `${baseUrl()}/dashboard/rapports` }, draft: null,
      destinations: targets.map((target) => ({ id: target.id, kind: target.kind, config: target.config })),
    });
  } catch (error) {
    console.error('Rapport (connecteur)', error instanceof Error ? error.message : error);
  }
}

/** Rapport ajouté au document « Aumatly — Comptes rendus » des comptes Google reliés. Ne lève jamais. */
async function appendReportToGoogleDocs(teamId: number, text: string) {
  try {
    for (const destination of await googleDestinations(teamId)) {
      if (!googleServicesOf(destination.config).includes('docs') || !destination.config.documentId) continue;
      const token = await accessTokenFor(destination);
      if (token) await appendDocEntry(token, destination.config.documentId, `Rapport du ${new Date().toLocaleDateString('fr-FR')}`, text);
    }
  } catch (error) {
    console.error('Rapport (Google Docs)', error instanceof Error ? error.message : 'erreur inattendue');
  }
}
