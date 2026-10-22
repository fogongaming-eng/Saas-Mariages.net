/**
 * Lecture et tri de la boîte Gmail d'un prestataire, après SA connexion Google.
 * Idempotent : chaque message est enregistré une seule fois (team_id + identifiant Gmail) ; rejouer une
 * synchronisation interrompue ne crée ni demande en double ni libellé en double.
 */
import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import { destinations, leads, mailItems, mailboxSyncs, teams, type MailCategory } from '@/lib/db/schema';
import { decryptSecret } from '@/lib/google/crypto';
import { googleServicesOf, isOAuthGoogle } from '@/lib/google/destination';
import { GmailAuthError, accessTokenFor, gmailClient, type GmailClient, type GmailMessage } from './gmail-api';
import { LABELS, triageEmail, type AiClassifier } from './triage';

type Db = PgDatabase<any, any>;

/** Ce que la synchronisation déclenche dans le reste d'Aumatly (création de la demande, brouillon…). */
export type MailHandlers = {
  /** Nouvelle demande ou réponse d'un couple : renvoie la demande concernée. */
  ingest(teamId: number, message: GmailMessage, category: 'demande' | 'couple'): Promise<{ leadId: number | null }>;
};

export type SyncDeps = {
  fetch?: typeof fetch;
  classify: (teamId: number) => AiClassifier | null;
  handlers: MailHandlers;
  credentials: { clientId: string; clientSecret: string } | null;
  secret?: string;
  /** Première lecture : jusqu'où remonter, et combien de messages au plus. */
  initialQuery?: string;
  initialMax?: number;
  now?: () => Date;
};

export type SyncStats = { status: 'operationnelle' | 'a_reconnecter' | 'erreur' | 'non_connecte'; read: number; sorted: Partial<Record<MailCategory, number>>; leads: number; skipped: number };

/** Destinations Google d'une équipe qui ont accordé Gmail. */
export async function gmailDestinations(db: Db, teamId?: number) {
  const rows = await db.select().from(destinations).where(teamId ? and(eq(destinations.kind, 'google'), eq(destinations.teamId, teamId)) : eq(destinations.kind, 'google'));
  return rows.filter((row: any) => row.enabled && isOAuthGoogle(row.kind, row.config) && googleServicesOf(row.config).includes('gmail'));
}

async function ensureLabels(client: GmailClient, known: Partial<Record<MailCategory, string>>) {
  const out = { ...known };
  const missing = (Object.keys(LABELS) as MailCategory[]).filter((c) => !out[c]);
  if (missing.length === 0) return out;
  const existing = new Map((await client.labels()).map((l) => [l.name, l.id]));
  for (const category of missing) {
    const name = LABELS[category];
    out[category] = existing.get(name) ?? (await client.createLabel(name)).id;
  }
  return out;
}

export async function syncMailbox(db: Db, teamId: number, destinationId: number, deps: SyncDeps): Promise<SyncStats> {
  const stats: SyncStats = { status: 'operationnelle', read: 0, sorted: {}, leads: 0, skipped: 0 };
  const now = deps.now ?? (() => new Date());
  // Filtre team_id systématique : une équipe ne peut jamais lire la boîte d'une autre.
  const [destination] = await db.select().from(destinations).where(and(eq(destinations.id, destinationId), eq(destinations.teamId, teamId))).limit(1);
  if (!destination || !isOAuthGoogle(destination.kind, destination.config) || !googleServicesOf(destination.config).includes('gmail')) {
    return { ...stats, status: 'non_connecte' };
  }
  const config = destination.config as Record<string, string>;

  let [sync] = await db.select().from(mailboxSyncs).where(and(eq(mailboxSyncs.destinationId, destinationId), eq(mailboxSyncs.teamId, teamId))).limit(1);
  if (!sync) {
    [sync] = await db.insert(mailboxSyncs).values({ teamId, destinationId, email: config.email ?? '' }).onConflictDoNothing().returning();
    [sync] = sync ? [sync] : await db.select().from(mailboxSyncs).where(eq(mailboxSyncs.destinationId, destinationId)).limit(1);
  }

  const fail = async (status: 'a_reconnecter' | 'erreur', message: string) => {
    await db.update(mailboxSyncs).set({ status, lastError: message.slice(0, 200), lastSyncAt: now() }).where(eq(mailboxSyncs.id, sync.id));
    if (status === 'a_reconnecter') {
      await db.update(destinations).set({ config: { ...config, reconnect: 'true' } }).where(and(eq(destinations.id, destinationId), eq(destinations.teamId, teamId)));
    }
    return { ...stats, status };
  };

  const refreshToken = config.refreshTokenEnc ? decryptSecret(config.refreshTokenEnc, deps.secret) : null;
  if (!refreshToken || !deps.credentials) return fail('a_reconnecter', 'Autorisation Google illisible : reconnectez Google.');

  try {
    const client = gmailClient(await accessTokenFor({ refreshToken, ...deps.credentials }, deps.fetch), deps.fetch);
    const labels = await ensureLabels(client, sync.labels ?? {});

    // Nouveaux messages : depuis le point de reprise, sinon (première fois, ou point oublié par Gmail) par recherche.
    let ids: string[];
    let historyId = sync.historyId;
    const fromHistory = historyId ? await client.history(historyId) : null;
    if (fromHistory) { ids = fromHistory.ids; historyId = fromHistory.historyId; }
    else {
      const profile = await client.profile();
      ids = await client.list(deps.initialQuery ?? 'in:inbox newer_than:14d', deps.initialMax ?? 100);
      historyId = profile.historyId;
    }

    const done = ids.length
      ? new Set((await db.select({ id: mailItems.gmailId }).from(mailItems).where(and(eq(mailItems.teamId, teamId), inArray(mailItems.gmailId, ids)))).map((r: { id: string }) => r.id))
      : new Set<string>();
    const known = new Set<string>((await db.select({ email: leads.email }).from(leads).where(and(eq(leads.teamId, teamId), isNotNull(leads.email))))
      .map((r: { email: string | null }) => (r.email ?? '').toLowerCase()));
    const classify = deps.classify(teamId);
    const [team] = await db.select({ leadSenders: teams.leadSenders }).from(teams).where(eq(teams.id, teamId)).limit(1);
    const leadSenders: string[] = team?.leadSenders ?? [];

    // Du plus ancien au plus récent : une réponse arrive après la demande qu'elle suit.
    for (const id of [...ids].reverse()) {
      if (done.has(id)) { stats.skipped++; continue; }
      const message = await client.get(id);
      stats.read++;
      const decision = await triageEmail(message, known, classify, leadSenders);
      let leadId: number | null = null;
      if (decision.category === 'demande' || decision.category === 'couple') {
        leadId = (await deps.handlers.ingest(teamId, message, decision.category)).leadId;
        if (leadId && decision.category === 'demande') stats.leads++;
      }
      // Le message est d'abord enregistré (verrou d'idempotence), puis libellé dans Gmail.
      const inserted = await db.insert(mailItems).values({
        teamId, gmailId: id, threadId: message.threadId, sender: message.from?.slice(0, 255) ?? null, subject: message.subject?.slice(0, 255) ?? null,
        receivedAt: message.date, category: decision.category, decidedBy: decision.decidedBy, reason: decision.reason.slice(0, 200), leadId,
      }).onConflictDoNothing().returning({ id: mailItems.id });
      if (inserted.length === 0) { stats.skipped++; continue; }
      const labelId = labels[decision.category];
      if (labelId) {
        await client.addLabels(id, [labelId]);
        await db.update(mailItems).set({ labeled: true }).where(eq(mailItems.id, inserted[0]!.id));
      }
      stats.sorted[decision.category] = (stats.sorted[decision.category] ?? 0) + 1;
    }

    await db.update(mailboxSyncs).set({ historyId, labels, status: 'operationnelle', lastError: null, lastSyncAt: now() }).where(eq(mailboxSyncs.id, sync.id));
    return stats;
  } catch (error) {
    if (error instanceof GmailAuthError) return fail('a_reconnecter', error.message);
    return fail('erreur', error instanceof Error ? error.message : 'erreur inconnue');
  }
}
