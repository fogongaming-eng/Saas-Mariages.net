import 'server-only';

import { randomUUID } from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { destinations, notifications, type Lead, type Team } from '@/lib/db/schema';
import { connectorConfig, isOAuthGoogle } from '@/lib/google/destination';
import { buildRecap } from './recap';
import { isDiscordBot, managedDiscordWebhooksOf } from '@/lib/messaging/discord';
import { routeBotDestination } from '@/lib/messaging/routing';

export type ConnectorEventType = 'lead.created' | 'draft.ready' | 'reply.sent' | 'followup.due';
export type ReportEventType = 'report.ready';

const TITLES: Record<ConnectorEventType, string> = {
  'lead.created': 'Nouvelle demande',
  'draft.ready': 'Réponse prête',
  'reply.sent': 'Réponse envoyée',
  'followup.due': 'Relance à faire',
};

/** Le connecteur répond-il vraiment ? (et pas seulement : le secret est-il défini) */
export async function connectorOnline(): Promise<boolean> {
  if (!connectorConfigured()) return false;
  const url = (process.env.CONNECTOR_URL || 'http://localhost:4710').replace(/\/$/, '');
  try {
    const response = await fetch(`${url}/v1/health`, { signal: AbortSignal.timeout(1500), cache: 'no-store' });
    return response.ok;
  } catch {
    return false;
  }
}

export function connectorConfigured(): boolean {
  return Boolean(process.env.CONNECTOR_SECRET);
}

function baseUrl(): string {
  return (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
}

export type ConnectorResult = { id: number; kind: string; ok: boolean; error?: string };

type EventDestination = { id: number; kind: string; config: Record<string, string> };

/** Les secrets des destinations sont déchiffrés au dernier moment ; une configuration illisible est refusée. */
function withConnectorConfigs(event: unknown): { event: unknown; broken: { id: number; kind: string }[] } {
  const record = event as { type?: string; destinations?: EventDestination[] };
  if (!Array.isArray(record?.destinations)) return { event, broken: [] };
  const broken: { id: number; kind: string }[] = [];
  const mapped = record.destinations.flatMap((destination) => {
    if (isDiscordBot(destination.kind, destination.config)
      && (destination.config.webhooksEnc || destination.config.channelWebhooksEnc)
      && !managedDiscordWebhooksOf(destination.config)) {
      broken.push({ id: destination.id, kind: destination.kind });
      return [];
    }
    // Robots Aumatly : bon salon, types coupés sautés, jeton du robot ajouté ici seulement.
    const bot = routeBotDestination(destination.kind, destination.config, record.type ?? '');
    if (bot === null) return [];
    if (bot) return [{ ...destination, config: bot.config }];
    const resolved = connectorConfig(destination.kind, destination.config);
    if (resolved.broken) {
      broken.push({ id: destination.id, kind: destination.kind });
      return [];
    }
    return [{ ...destination, config: resolved.config }];
  });
  return { event: { ...record, destinations: mapped }, broken };
}

/** Google a refusé le jeton (révoqué, expiré) ou il est illisible : la ligne passe en « À reconnecter ». */
async function flagGoogleReconnect(results: ConnectorResult[], broken: number[], teamId: number) {
  const ids = new Set(broken);
  for (const result of results) {
    if (result.kind === 'google' && !result.ok && /Autorisation Google refusée|Configuration Google incomplète/.test(result.error ?? '')) ids.add(result.id);
  }
  for (const id of ids) {
    const [row] = await db.select().from(destinations).where(and(eq(destinations.id, id), eq(destinations.teamId, teamId))).limit(1);
    if (row && isOAuthGoogle(row.kind, row.config) && row.config.reconnect !== 'true') {
      await db.update(destinations).set({ config: { ...row.config, reconnect: 'true' } }).where(and(eq(destinations.id, id), eq(destinations.teamId, teamId)));
    }
  }
}

/** Envoie un événement au connecteur local et renvoie le résultat par destination. */
export async function postToConnector(event: unknown, teamId: number): Promise<{ ok: true; results: ConnectorResult[] } | { ok: false; error: string }> {
  if (!connectorConfigured()) return { ok: false, error: 'Connecteur non configuré (CONNECTOR_SECRET manquant).' };
  const url = (process.env.CONNECTOR_URL || 'http://localhost:4710').replace(/\/$/, '');
  try {
    const prepared = withConnectorConfigs(event);
    const response = await fetch(`${url}/v1/events`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-connector-secret': process.env.CONNECTOR_SECRET! },
      body: JSON.stringify(prepared.event),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) return { ok: false, error: `Le connecteur a répondu ${response.status}.` };
    const data = (await response.json()) as { results?: ConnectorResult[] };
    const results = [
      ...(data.results ?? []),
      ...prepared.broken.map(({ id, kind }) => ({ id, kind, ok: false, error: 'Configuration secrète illisible : reconnectez cette destination.' })),
    ];
    await flagGoogleReconnect(results, prepared.broken.filter((item) => item.kind === 'google').map((item) => item.id), teamId).catch(() => undefined);
    return { ok: true, results };
  } catch {
    return { ok: false, error: 'Connecteur injoignable : lancez « npm run demarrer » (ou « npm run connecteur ») sur cet ordinateur.' };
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
  }, team.id);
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
export async function emitLeadEvent(team: Team, lead: Lead, type: ConnectorEventType, extra?: { draft?: { subject: string; body: string; plan?: string[] } | null }) {
  try {
    if (type === 'followup.due' && lead.nextFollowUpAt) {
      // Une seule alerte par échéance de relance, même si le professionnel l'a fermée (✕).
      const last = (await db.select({ createdAt: notifications.createdAt }).from(notifications)
        .where(and(eq(notifications.leadId, lead.id), eq(notifications.type, 'followup'))).orderBy(desc(notifications.createdAt)).limit(1))[0];
      if (last && last.createdAt >= lead.nextFollowUpAt) return { sent: false as const, reason: 'already_notified' as const };
    }
    if (type !== 'reply.sent') {
      const plan = extra?.draft?.plan?.length ? `Plan de réponse :\n${extra.draft.plan.map((step, index) => `${index + 1}. ${step}`).join('\n')}` : undefined;
      await upsertNotification(team, lead, type, plan);
    } else {
      await resolveNotifications(team.id, lead.id);
    }
    if (!connectorConfigured()) return { sent: false as const, reason: 'not_configured' as const };
    const targets = await db.select().from(destinations).where(and(eq(destinations.teamId, team.id), eq(destinations.enabled, true)));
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
      recap: buildRecap(lead),
      links: { lead: `${base}/dashboard/demandes/${lead.id}`, generateReply: `${base}/dashboard/demandes/${lead.id}?ia=1`, notifications: `${base}/dashboard/notifications` },
      draft: extra?.draft ?? null,
      destinations: targets.map((target) => ({ id: target.id, kind: target.kind, config: target.config })),
    };
    const result = await postToConnector(event, team.id);
    return result.ok ? { sent: true as const } : { sent: false as const, reason: 'error' as const };
  } catch (error) {
    console.error('Connecteur', error instanceof Error ? error.message : error);
    return { sent: false as const, reason: 'error' as const };
  }
}

/** Partage un rapport (récapitulatif, diagnostic, critères) avec les destinations du professionnel. Ne lève jamais. */
export async function emitReportEvent(team: Team, text: string) {
  try {
    if (!connectorConfigured()) return;
    const targets = await db.select().from(destinations).where(and(eq(destinations.teamId, team.id), eq(destinations.enabled, true)));
    if (targets.length === 0) return;
    await postToConnector({
      id: `evt_${randomUUID()}`, type: 'report.ready' satisfies ReportEventType, occurredAt: new Date().toISOString(), teamName: team.name,
      lead: { id: 0, coupleName: 'Rapport', email: null, phone: null, weddingDate: null, location: null, guests: null, budget: null, message: null, source: 'rapport', dateConflict: false },
      recap: text, links: { notifications: `${baseUrl()}/dashboard/rapports` }, draft: null,
      destinations: targets.map((target) => ({ id: target.id, kind: target.kind, config: target.config })),
    }, team.id);
  } catch (error) {
    console.error('Rapport (connecteur)', error instanceof Error ? error.message : error);
  }
}
