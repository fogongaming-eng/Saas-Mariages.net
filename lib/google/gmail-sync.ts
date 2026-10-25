import 'server-only';

// Récupération automatique des demandes : dans le Gmail relié du prestataire, Aumatly demande à
// Google uniquement :
//   1. les e-mails envoyés par Mariages.net (nouvelles demandes et nouveaux messages) ;
//   2. les e-mails des couples déjà suivis (leurs réponses arrêtent les relances).
// Le filtre est appliqué chez Google : aucun autre e-mail n'est lu. Lancée toutes les 2 à 5 minutes,
// juste après la liaison du compte, et à la demande (« Vérifier maintenant »).

import { and, desc, eq, isNotNull, notInArray } from 'drizzle-orm';
import { simpleParser } from 'mailparser';
import { db } from '@/lib/db/drizzle';
import { destinations, leads, teams, type Destination } from '@/lib/db/schema';
import { ingestEmailForTeam } from '@/lib/leads/ingest';
import { handleNewLead, recordReceivedMessage } from '@/lib/leads/service';
import { emitLeadEvent } from '@/lib/connector/notify';
import { googleServicesOf, isOAuthGoogle } from './destination';
import { getGmailRaw, gmailQuery, listGmailMessages, type Fetch } from './api';
import { accessTokenFor, markReconnect } from './sync';

export type GmailStats = { accounts: number; checked: number; created: number; attached: number; duplicates: number; ignored: number };

const empty = (): GmailStats => ({ accounts: 0, checked: 0, created: 0, attached: 0, duplicates: 0, ignored: 0 });

/** Adresses des couples suivis (demandes ouvertes), pour relever leurs réponses directes. */
async function followedAddresses(teamId: number, own: string): Promise<string[]> {
  const rows = await db.select({ email: leads.email }).from(leads)
    .where(and(eq(leads.teamId, teamId), isNotNull(leads.email), notInArray(leads.status, ['gagne', 'perdu'])))
    .orderBy(desc(leads.lastContactAt)).limit(40);
  const safe = /^[\w.+-]+@[\w-]+(\.[\w-]+)+$/;
  return [...new Set(rows.map((row) => row.email!.toLowerCase()))].filter((email) => safe.test(email) && email !== own.toLowerCase() && !/mariages\.net$/i.test(email));
}

/** Relève un compte Google relié. Ne lève jamais. */
export async function pollGmailDestination(destination: Destination, fetchImpl: Fetch = fetch): Promise<GmailStats> {
  const stats = empty();
  try {
    if (!isOAuthGoogle(destination.kind, destination.config) || !googleServicesOf(destination.config).includes('gmail')) return stats;
    const team = (await db.select().from(teams).where(eq(teams.id, destination.teamId)).limit(1))[0];
    if (!team) return stats;
    // Tour de rôle : la tentative est notée même si Google échoue, pour que les autres comptes passent.
    await db.update(destinations).set({ config: { ...destination.config, gmailAttemptAt: new Date().toISOString() } }).where(eq(destinations.id, destination.id));
    const token = await accessTokenFor(destination, fetchImpl);
    if (!token) return stats;
    stats.accounts = 1;

    const cursor = Number(destination.config.gmailCursor) || null; // secondes : dernier e-mail traité
    const after = cursor ? cursor - 60 : null;
    const couples = await followedAddresses(team.id, destination.config.email ?? '');
    const queries = [gmailQuery(after)];
    if (couples.length) queries.push(`from:(${couples.join(' OR ')}) ${after ? `after:${after}` : 'newer_than:14d'}`);

    const ids = new Map<string, true>();
    for (const query of queries) {
      const list = await listGmailMessages(token, query, fetchImpl);
      if (!list.ok) { if (list.reauth) await markReconnect(destination); return stats; }
      for (const message of list.data?.messages ?? []) ids.set(message.id, true);
    }
    let newest = cursor ?? 0;

    // Du plus ancien au plus récent (Gmail renvoie le plus récent d'abord) : les réponses suivent leur demande.
    const fetched: { id: string; at: number; raw: string; threadId: string | null }[] = [];
    for (const id of ids.keys()) {
      const message = await getGmailRaw(token, id, fetchImpl);
      if (!message.ok || !message.data?.raw) continue;
      fetched.push({ id, at: Number(message.data.internalDate ?? 0), raw: message.data.raw, threadId: message.data.threadId ?? null });
    }
    fetched.sort((a, b) => a.at - b.at);

    for (const message of fetched) {
      stats.checked++;
      newest = Math.max(newest, Math.floor(message.at / 1000));
      const parsed = await simpleParser(Buffer.from(message.raw, 'base64url'));
      const messageId = parsed.messageId ?? `gmail:${message.id}`;

      // Réponse directe d'un couple suivi : rattachée à sa demande par son adresse (le texte cité,
      // qui contient souvent la signature du prestataire, est retiré et n'est jamais analysé).
      const sender = parsed.from?.value?.[0]?.address?.toLowerCase();
      if (sender && couples.includes(sender)) {
        const lead = (await db.select().from(leads)
          .where(and(eq(leads.teamId, team.id), eq(leads.email, sender), notInArray(leads.status, ['gagne', 'perdu'])))
          .orderBy(desc(leads.createdAt)).limit(1))[0];
        const body = stripQuoted(parsed.text ?? '');
        if (lead && body) {
          const attached = await recordReceivedMessage(team, lead, body, messageId.slice(0, 255));
          if (attached) { stats.attached++; await emitLeadEvent(team, lead, 'message.received', { note: body }); }
          else stats.duplicates++;
          continue;
        }
      }

      const result = await ingestEmailForTeam(team, {
        from: parsed.from?.text ?? null,
        replyTo: parsed.replyTo?.text ?? null,
        subject: parsed.subject ?? null,
        text: parsed.text ?? null,
        html: typeof parsed.html === 'string' ? parsed.html : null,
        messageId,
      });
      if (result.status === 'created') {
        stats.created++;
        // Conversation d'origine : pour répondre au bon endroit depuis le Gmail du prestataire.
        const replyTo = parsed.replyTo?.value?.[0]?.address?.toLowerCase() ?? undefined;
        const google = { ...(result.lead.google ?? {}), threadId: message.threadId ?? undefined, messageId: parsed.messageId ?? undefined, replyTo, subject: parsed.subject?.slice(0, 255) };
        await db.update(leads).set({ google }).where(eq(leads.id, result.lead.id));
        await handleNewLead(result.team, { ...result.lead, google });
      } else if (result.status === 'attached') stats.attached++;
      else if (result.status === 'duplicate') stats.duplicates++;
      else stats.ignored++;
    }

    const fresh = (await db.select().from(destinations).where(eq(destinations.id, destination.id)).limit(1))[0];
    if (fresh) await db.update(destinations).set({ config: { ...fresh.config, gmailCursor: String(newest || Math.floor(Date.now() / 1000)), gmailCheckedAt: new Date().toISOString() } }).where(eq(destinations.id, destination.id));
  } catch (error) {
    console.error('Gmail (relève)', error instanceof Error ? error.message : 'erreur inattendue');
  }
  return stats;
}

export type PollAllStats = GmailStats & { pending: number };

/**
 * Tous les comptes Google reliés avec la réception (tâche planifiée). Chaque compte est relevé
 * séparément, avec son propre accès et son propre curseur, et ses demandes vont dans l'espace de son
 * prestataire. Le compte relevé il y a le plus longtemps passe en premier et plusieurs comptes sont
 * relevés en parallèle : si le temps manque, ce sont les suivants qui passent au prochain tour, jamais
 * toujours les mêmes.
 */
export async function pollAllGmail(fetchImpl: Fetch = fetch, options: { budgetMs?: number; concurrency?: number } = {}): Promise<PollAllStats> {
  const budgetMs = options.budgetMs ?? 45_000;
  const concurrency = Math.max(1, options.concurrency ?? 4);
  const startedAt = Date.now();
  const total = empty();
  const checkedAt = (row: Destination) => Date.parse(row.config.gmailAttemptAt ?? row.config.gmailCheckedAt ?? '') || 0;
  const queue = (await db.select().from(destinations).where(eq(destinations.kind, 'google')))
    .filter((row) => row.enabled && row.config.reconnect !== 'true' && isOAuthGoogle(row.kind, row.config) && googleServicesOf(row.config).includes('gmail'))
    .sort((a, b) => checkedAt(a) - checkedAt(b));
  let next = 0;
  const worker = async () => {
    while (next < queue.length && Date.now() - startedAt < budgetMs) {
      const row = queue[next++];
      const stats = await pollGmailDestination(row, fetchImpl);
      for (const key of Object.keys(total) as (keyof GmailStats)[]) total[key] += stats[key];
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, worker));
  return { ...total, pending: queue.length - next };
}

/** Garde la réponse elle-même : coupe au premier « Le … a écrit : » / « On … wrote: » ou bloc cité « > ». */
export function stripQuoted(text: string): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  for (const line of lines) {
    if (/^\s*>/.test(line)) break;
    if (/^\s*(le\s.+a\s[ée]crit\s*:|on\s.+wrote\s*:|-{2,}\s*(message d.origine|original message)|de\s*:\s.+@)/i.test(line)) break;
    out.push(line);
  }
  return out.join('\n').trim().slice(0, 10000);
}
