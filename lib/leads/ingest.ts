import 'server-only';

import { createHash } from 'node:crypto';
import { and, desc, eq, gte, notInArray } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { leadMessages, leads, teams, type Lead, type Team } from '@/lib/db/schema';
import { parseLeadEmail, tokenFromRecipients, type InboundEmail } from '@/lib/leads/parse-email';
import { createLead, recordReceivedMessage } from '@/lib/leads/service';
import { emitLeadEvent } from '@/lib/connector/notify';

export type IncomingEmail = InboundEmail & { to: string; messageId: string | null };
export type IngestResult =
  | { status: 'unknown_recipient' | 'duplicate' }
  | { status: 'attached'; leadId: number }
  | { status: 'created'; leadId: number; team: Team; lead: Lead };

export { tokenFromRecipients };

/**
 * Traite un e-mail reçu, quelle que soit sa source (webhook Postmark/Mailgun, relève Gmail) :
 * doublon ignoré, réponse d'un couple rattachée à sa demande, sinon nouvelle demande.
 */
export async function ingestEmail(email: IncomingEmail): Promise<IngestResult> {
  const token = tokenFromRecipients(email.to);
  if (!token) return { status: 'unknown_recipient' };
  const team = (await db.select().from(teams).where(eq(teams.inboundToken, token)).limit(1))[0];
  if (!team) return { status: 'unknown_recipient' };
  return ingestEmailForTeam(team, email);
}

/** Même traitement pour un espace déjà identifié (ex. e-mail relevé dans le Gmail relié du prestataire). */
export async function ingestEmailForTeam(team: Team, email: Omit<IncomingEmail, 'to'>): Promise<IngestResult> {
  const parsed = parseLeadEmail(email);
  const externalId = (email.messageId || createHash('sha256').update(`${email.from}|${email.subject}|${email.text ?? email.html}`).digest('hex')).slice(0, 255);

  // E-mail déjà reçu (renvoi du fournisseur, double transfert) : rien à faire.
  const seen = await db.select({ id: leadMessages.id }).from(leadMessages).where(and(eq(leadMessages.teamId, team.id), eq(leadMessages.externalId, externalId))).limit(1);
  if (seen.length > 0) return { status: 'duplicate' };

  // Réponse d'un couple déjà suivi : on l'ajoute à sa conversation et la relance s'arrête.
  // 1. même adresse e-mail ; 2. notification de la plateforme (« nouveau message de… ») au même nom.
  const open = and(eq(leads.teamId, team.id), notInArray(leads.status, ['gagne', 'perdu']));
  let existing = parsed.email
    ? (await db.select().from(leads).where(and(open, eq(leads.email, parsed.email))).orderBy(desc(leads.createdAt)).limit(1))[0]
    : undefined;
  if (!existing && parsed.fromMariagesNet && parsed.coupleName !== 'Couple sans nom' && isFollowUpNotice(email.subject)) {
    const since = new Date(Date.now() - 180 * 24 * 60 * 60 * 1000);
    const candidates = await db.select().from(leads).where(and(open, gte(leads.createdAt, since))).orderBy(desc(leads.createdAt)).limit(500);
    existing = candidates.find((lead) => sameName(lead.coupleName, parsed.coupleName));
  }
  if (existing) {
    const attached = await recordReceivedMessage(team, existing, parsed.message, externalId);
    if (attached) await emitLeadEvent(team, existing, 'message.received', { note: parsed.message });
    return attached ? { status: 'attached', leadId: existing.id } : { status: 'duplicate' };
  }

  const lead = await createLead(team, {
    coupleName: parsed.coupleName, email: parsed.email, phone: parsed.phone, weddingDate: parsed.weddingDate,
    guests: parsed.guests, location: parsed.location, budget: parsed.budget, message: parsed.message,
  }, { source: parsed.fromMariagesNet ? 'mariages_net' : 'email', externalId });
  if (!lead) return { status: 'duplicate' };
  return { status: 'created', leadId: lead.id, team, lead };
}

const normalize = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\bet\b/g, '&').replace(/[^a-z&]+/g, ' ').trim();
const sameName = (a: string, b: string) => normalize(a) === normalize(b);
/** Objet d'une notification de suivi (et non d'une nouvelle demande). */
const isFollowUpNotice = (subject: string | null | undefined) => /nouveau message|vous a r[ée]pondu|a r[ée]pondu|r[ée]ponse de|message de/i.test(subject ?? '') && !/nouvelle demande/i.test(subject ?? '');
