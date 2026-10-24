import 'server-only';

// Récupération automatique des demandes : dans le Gmail relié du prestataire, Aumatly demande à
// Google uniquement les e-mails envoyés par Mariages.net (filtre appliqué chez Google), en crée
// les fiches (nom, date, lieu, téléphone…) et lance le reste (Agenda, Sheets, Contacts, IA).
// Aucun autre e-mail n'est lu. Lancée toutes les 2 à 5 minutes et juste après la connexion de Google.

import { eq } from 'drizzle-orm';
import { simpleParser } from 'mailparser';
import { db } from '@/lib/db/drizzle';
import { destinations, teams, type Destination } from '@/lib/db/schema';
import { ingestEmailForTeam } from '@/lib/leads/ingest';
import { handleNewLead } from '@/lib/leads/service';
import { googleServicesOf, isOAuthGoogle } from './destination';
import { getGmailRaw, gmailQuery, listGmailMessages, type Fetch } from './api';
import { accessTokenFor, markReconnect } from './sync';

export type GmailStats = { accounts: number; checked: number; created: number; attached: number; duplicates: number; ignored: number };

const empty = (): GmailStats => ({ accounts: 0, checked: 0, created: 0, attached: 0, duplicates: 0, ignored: 0 });

/** Relève un compte Google relié. Ne lève jamais. */
export async function pollGmailDestination(destination: Destination, fetchImpl: Fetch = fetch): Promise<GmailStats> {
  const stats = empty();
  try {
    if (!isOAuthGoogle(destination.kind, destination.config) || !googleServicesOf(destination.config).includes('gmail')) return stats;
    const team = (await db.select().from(teams).where(eq(teams.id, destination.teamId)).limit(1))[0];
    if (!team) return stats;
    const token = await accessTokenFor(destination, fetchImpl);
    if (!token) return stats;
    stats.accounts = 1;

    const cursor = Number(destination.config.gmailCursor) || null; // secondes : dernier e-mail traité
    const list = await listGmailMessages(token, gmailQuery(cursor ? cursor - 60 : null), fetchImpl);
    if (!list.ok) { if (list.reauth) await markReconnect(destination); return stats; }
    let newest = cursor ?? 0;

    // Du plus ancien au plus récent : les réponses d'un couple se rattachent à sa demande.
    for (const { id } of [...(list.data?.messages ?? [])].reverse()) {
      const message = await getGmailRaw(token, id, fetchImpl);
      if (!message.ok || !message.data?.raw) continue;
      stats.checked++;
      newest = Math.max(newest, Math.floor(Number(message.data.internalDate ?? 0) / 1000));
      const parsed = await simpleParser(Buffer.from(message.data.raw, 'base64url'));
      const result = await ingestEmailForTeam(team, {
        from: parsed.from?.text ?? null,
        replyTo: parsed.replyTo?.text ?? null,
        subject: parsed.subject ?? null,
        text: parsed.text ?? null,
        html: typeof parsed.html === 'string' ? parsed.html : null,
        messageId: parsed.messageId ?? `gmail:${id}`,
      });
      if (result.status === 'created') { stats.created++; await handleNewLead(result.team, result.lead); }
      else if (result.status === 'attached') stats.attached++;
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

/** Tous les comptes Google reliés avec Gmail (tâche planifiée). */
export async function pollAllGmail(fetchImpl: Fetch = fetch): Promise<GmailStats> {
  const total = empty();
  const rows = await db.select().from(destinations).where(eq(destinations.kind, 'google'));
  for (const row of rows) {
    if (!row.enabled || row.config.reconnect === 'true' || !isOAuthGoogle(row.kind, row.config) || !googleServicesOf(row.config).includes('gmail')) continue;
    const stats = await pollGmailDestination(row, fetchImpl);
    for (const key of Object.keys(total) as (keyof GmailStats)[]) total[key] += stats[key];
  }
  return total;
}
