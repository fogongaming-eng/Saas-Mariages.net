import 'server-only';

import { createHash } from 'node:crypto';
import { and, desc, eq, notInArray } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { leadMessages, leads, teams, type Lead, type Team } from '@/lib/db/schema';
import { parseLeadEmail, tokenFromRecipients, type InboundEmail } from '@/lib/leads/parse-email';
import { createLead, recordReceivedMessage } from '@/lib/leads/service';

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
  return ingestForTeam(team, email);
}

/** Même traitement, pour un e-mail lu directement dans la boîte Gmail du prestataire (équipe déjà connue). */
export async function ingestForTeam(team: Team, email: InboundEmail & { messageId: string | null }): Promise<IngestResult> {
  const parsed = parseLeadEmail(email);
  const externalId = (email.messageId || createHash('sha256').update(`${email.from}|${email.subject}|${email.text ?? email.html}`).digest('hex')).slice(0, 255);

  // E-mail déjà reçu (renvoi du fournisseur, double transfert) : rien à faire.
  const seen = await db.select({ id: leadMessages.id }).from(leadMessages).where(and(eq(leadMessages.teamId, team.id), eq(leadMessages.externalId, externalId))).limit(1);
  if (seen.length > 0) return { status: 'duplicate' };

  // Réponse d'un couple déjà suivi : on l'ajoute à sa conversation et la relance s'arrête.
  if (parsed.email) {
    const existing = (await db.select().from(leads)
      .where(and(eq(leads.teamId, team.id), eq(leads.email, parsed.email), notInArray(leads.status, ['gagne', 'perdu'])))
      .orderBy(desc(leads.createdAt)).limit(1))[0];
    if (existing) {
      const attached = await recordReceivedMessage(team, existing, parsed.message, externalId);
      return attached ? { status: 'attached', leadId: existing.id } : { status: 'duplicate' };
    }
  }

  const lead = await createLead(team, {
    coupleName: parsed.coupleName, email: parsed.email, phone: parsed.phone, weddingDate: parsed.weddingDate,
    guests: parsed.guests, location: parsed.location, budget: parsed.budget, message: parsed.message, sourceUrl: parsed.sourceUrl,
  }, { source: parsed.fromMariagesNet ? 'mariages_net' : 'email', externalId });
  if (!lead) return { status: 'duplicate' };
  return { status: 'created', leadId: lead.id, team, lead };
}
