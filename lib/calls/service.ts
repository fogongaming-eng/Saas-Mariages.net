/**
 * Identification des appels entrants (application Android) : appairage du téléphone, jeton par appareil, annuaire de
 * l'équipe, appel signalé, fiche « Voir plus » et alerte sur l'ordinateur. Tout est limité à l'équipe (`team_id`).
 * Aucun contact du téléphone n'est lu ni écrit ; un numéro qui ne correspond à aucune demande est effacé après 24 h.
 */
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { and, desc, eq, gt, inArray, isNotNull, isNull, lt } from 'drizzle-orm';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import {
  callEvents, callTransfers, devicePairings, deviceTokens, leadMessages, leads, teamMembers, teams, users, type CallState, type Lead,
} from '@/lib/db/schema';
import { formatPhone, toE164 } from '@/lib/phone';
import { formatWeddingDate } from '@/lib/leads/render';
import { SOURCE_LABELS } from '@/components/app/lead-status';
import { normalizeCode } from './pairing-code';

type Db = PgDatabase<any, any>;

export type CallerMatch = {
  leadId: number;
  /** Ligne principale : « Léa & Thomas ». */
  name: string;
  /** Ligne grise : « Mariages.net · 14 juin 2027 · Lyon ». */
  label: string;
  status: Lead['status'];
  /** Toute la demande dans l'espace web. */
  url: string;
};

export function callerLabel(lead: Pick<Lead, 'source' | 'weddingDate' | 'location'>): string {
  return [SOURCE_LABELS[lead.source] ?? null, formatWeddingDate(lead.weddingDate) || null, lead.location || null].filter(Boolean).join(' · ');
}

export function toMatch(lead: Lead, base: string): CallerMatch {
  return { leadId: lead.id, name: lead.coupleName, label: callerLabel(lead), status: lead.status, url: `${base}/dashboard/demandes/${lead.id}` };
}

/** Demandes de l'équipe portant ce numéro, la plus récente d'abord (numéros comparés au format international). */
export async function findLeadsByPhone(db: Db, teamId: number, raw: string | null | undefined): Promise<{ number: string | null; leads: Lead[] }> {
  const number = toE164(raw);
  if (!number) return { number: null, leads: [] };
  const rows: Lead[] = await db.select().from(leads).where(and(eq(leads.teamId, teamId), isNotNull(leads.phone)))
    .orderBy(desc(leads.createdAt), desc(leads.id)).limit(5000);
  return { number, leads: rows.filter((lead) => toE164(lead.phone) === number).slice(0, 10) };
}

/** Annuaire de l'équipe (numéro → nom + ligne grise), gardé par le téléphone pour afficher le nom même hors réseau. */
export async function callerDirectory(db: Db, teamId: number) {
  const rows: Lead[] = await db.select().from(leads).where(and(eq(leads.teamId, teamId), isNotNull(leads.phone)))
    .orderBy(desc(leads.createdAt), desc(leads.id)).limit(5000);
  const seen = new Set<string>();
  const entries: { number: string; display: string; name: string; label: string; leadId: number }[] = [];
  for (const lead of rows) {
    const number = toE164(lead.phone);
    if (!number || seen.has(number)) continue; // un numéro = la demande la plus récente
    seen.add(number);
    entries.push({ number, display: formatPhone(number), name: lead.coupleName, label: callerLabel(lead), leadId: lead.id });
  }
  return entries.sort((a, b) => Number(a.number.slice(1)) - Number(b.number.slice(1)));
}

// ── Appairage et jetons des téléphones ─────────────────────────────────────────────────────

// Sans caractères ambigus (0/O, 1/I/L) : facile à recopier si besoin.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const PAIRING_VALIDITY_MS = 10 * 60 * 1000;

const hashCode = (code: string) => createHash('sha256').update(`aumatly-appairage:${normalizeCode(code)}`).digest('hex');
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** Nouveau code « XXXX-XXXX » (31⁸ combinaisons), valable 10 minutes, utilisable une fois. */
export async function createPairing(db: Db, teamId: number, userId: number, now = new Date()) {
  const raw = Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  const expiresAt = new Date(now.getTime() + PAIRING_VALIDITY_MS);
  await db.insert(devicePairings).values({ teamId, userId, codeHash: hashCode(raw), expiresAt });
  return { code: `${raw.slice(0, 4)}-${raw.slice(4)}`, expiresAt };
}

/** Nouveau jeton « aum_… » (montré une seule fois au téléphone) ; seule son empreinte est enregistrée. */
export async function createDeviceToken(db: Db, teamId: number, userId: number, label: string) {
  const token = `aum_${randomBytes(32).toString('base64url')}`;
  const [row] = await db.insert(deviceTokens).values({ teamId, userId, label: label.trim().slice(0, 100) || 'Téléphone Android', tokenHash: hashToken(token) }).returning({ id: deviceTokens.id });
  return { id: row!.id as number, token };
}

/** Échange un code valide contre l'accès du téléphone. Null si le code est faux, expiré ou déjà utilisé. */
export async function redeemPairing(db: Db, code: string, deviceLabel: string, now = new Date()) {
  const normalized = normalizeCode(code);
  if (normalized.length !== 8) return null;
  // Usage unique, même si deux téléphones envoient le code en même temps : seul le premier le marque utilisé.
  const [pairing] = await db.update(devicePairings).set({ usedAt: now })
    .where(and(eq(devicePairings.codeHash, hashCode(normalized)), isNull(devicePairings.usedAt), gt(devicePairings.expiresAt, now)))
    .returning({ teamId: devicePairings.teamId, userId: devicePairings.userId });
  if (!pairing) return null;
  const { token } = await createDeviceToken(db, pairing.teamId, pairing.userId, deviceLabel);
  const [team] = await db.select({ name: teams.name }).from(teams).where(eq(teams.id, pairing.teamId)).limit(1);
  const [user] = await db.select({ name: users.name, email: users.email }).from(users).where(eq(users.id, pairing.userId)).limit(1);
  return { token, teamName: (team?.name as string | undefined) ?? 'Aumatly', userName: (user?.name || user?.email || '') as string };
}

/** « Authorization: Bearer aum_… » → équipe et appareil, si le jeton existe et que son titulaire est toujours membre. */
export async function teamFromDeviceToken(db: Db, authorization: string | null, now = new Date()): Promise<{ teamId: number; userId: number; deviceId: number } | null> {
  const token = authorization?.trim().match(/^Bearer (aum_[\w-]{20,80})$/)?.[1];
  if (!token) return null;
  const digest = hashToken(token);
  const [row] = await db.select().from(deviceTokens).where(eq(deviceTokens.tokenHash, digest)).limit(1);
  if (!row || !timingSafeEqual(Buffer.from(row.tokenHash), Buffer.from(digest))) return null;
  const [member] = await db.select({ id: teamMembers.id }).from(teamMembers)
    .where(and(eq(teamMembers.userId, row.userId), eq(teamMembers.teamId, row.teamId))).limit(1);
  if (!member) return null;
  if (!row.lastUsedAt || now.getTime() - row.lastUsedAt.getTime() > 60_000) {
    await db.update(deviceTokens).set({ lastUsedAt: now }).where(eq(deviceTokens.id, row.id));
  }
  return { teamId: row.teamId, userId: row.userId, deviceId: row.id };
}

export async function listDevices(db: Db, teamId: number) {
  return db.select({ id: deviceTokens.id, label: deviceTokens.label, lastUsedAt: deviceTokens.lastUsedAt, createdAt: deviceTokens.createdAt })
    .from(deviceTokens).where(eq(deviceTokens.teamId, teamId)).orderBy(desc(deviceTokens.createdAt));
}

/** Retire un téléphone : son jeton cesse aussitôt de fonctionner (seulement dans l'équipe). */
export async function revokeDevice(db: Db, teamId: number, id: number) {
  const removed = await db.delete(deviceTokens).where(and(eq(deviceTokens.id, id), eq(deviceTokens.teamId, teamId))).returning({ id: deviceTokens.id });
  return removed.length > 0;
}

// ── Appels ─────────────────────────────────────────────────────────────────────────────────

/** Fiche complète pour « Voir plus » : informations, notes, conversation (sans brouillon) et appels précédents. */
export async function leadCard(db: Db, teamId: number, leadId: number, base: string) {
  const [lead] = (await db.select().from(leads).where(and(eq(leads.id, leadId), eq(leads.teamId, teamId))).limit(1)) as Lead[];
  if (!lead) return null;
  const messages = await db.select().from(leadMessages)
    .where(and(eq(leadMessages.leadId, lead.id), eq(leadMessages.teamId, teamId), inArray(leadMessages.kind, ['received', 'sent'])))
    .orderBy(desc(leadMessages.createdAt), desc(leadMessages.id)).limit(40);
  const calls = await db.select({ createdAt: callEvents.createdAt }).from(callEvents)
    .where(and(eq(callEvents.teamId, teamId), eq(callEvents.leadId, lead.id), eq(callEvents.state, 'sonne')))
    .orderBy(desc(callEvents.createdAt)).limit(10);
  const e164 = toE164(lead.phone);
  return {
    ...toMatch(lead, base),
    phone: e164 ? formatPhone(e164) : lead.phone,
    email: lead.email,
    weddingDate: lead.weddingDate,
    location: lead.location,
    guests: lead.guests,
    budget: lead.budget,
    dateConflict: lead.dateConflict,
    notes: lead.notes,
    receivedAt: lead.createdAt.toISOString(),
    messages: messages.reverse().map((message: typeof leadMessages.$inferSelect) => ({
      from: message.kind === 'received' ? 'couple' : 'vous',
      subject: message.subject,
      body: message.body.slice(0, 4000),
      at: message.createdAt.toISOString(),
    })),
    calls: calls.map((call: { createdAt: Date }) => call.createdAt.toISOString()),
  };
}

/** Appel signalé par le téléphone : enregistré avec le client reconnu, pour l'ordinateur et la fiche. */
export async function recordCallEvent(db: Db, teamId: number, deviceId: number | null, raw: string, state: CallState, base: string) {
  const { number, leads: found } = await findLeadsByPhone(db, teamId, raw);
  if (!number) return null;
  const lead = found[0] ?? null;
  await db.insert(callEvents).values({ teamId, deviceId, number, state, leadId: lead?.id ?? null });
  return { number, caller: lead ? toMatch(lead, base) : null };
}

/** Appels des dernières minutes de l'équipe, pour l'alerte « Appel entrant » dans l'espace web. */
export async function recentCalls(db: Db, teamId: number, since: Date, base: string) {
  const rows = await db.select({ event: callEvents, lead: leads }).from(callEvents)
    .leftJoin(leads, and(eq(callEvents.leadId, leads.id), eq(leads.teamId, teamId)))
    .where(and(eq(callEvents.teamId, teamId), gt(callEvents.createdAt, since)))
    .orderBy(desc(callEvents.createdAt), desc(callEvents.id)).limit(20);
  return rows.map(({ event, lead }: { event: typeof callEvents.$inferSelect; lead: Lead | null }) => ({
    id: event.id, state: event.state, number: event.number, display: formatPhone(event.number), at: event.createdAt.toISOString(),
    caller: lead ? toMatch(lead, base) : null,
  }));
}

/** Ménage : un numéro qui ne correspond à aucune demande n'est pas gardé plus de 24 heures. */
export async function purgeUnknownCalls(db: Db, now = new Date()) {
  const removed = await db.delete(callEvents)
    .where(and(isNull(callEvents.leadId), lt(callEvents.createdAt, new Date(now.getTime() - 24 * 3_600_000))))
    .returning({ id: callEvents.id });
  // Codes d'appairage expirés : plus utiles à rien.
  await db.delete(devicePairings).where(lt(devicePairings.expiresAt, new Date(now.getTime() - 24 * 3_600_000)));
  return removed.length;
}

// ── Transferts d'appel entre appareils ─────────────────────────────────────────────────────

export type TransferError = 'same_device' | 'device_not_found' | 'lead_not_found' | 'invalid_number';
export type TransferResult =
  | { ok: true; transfer: { id: number; status: string; createdAt: Date } }
  | { ok: false; error: TransferError };

/**
 * Transfère un appel (numéro et, s'il est connu, la fiche du client) vers un autre appareil de la même équipe. Le
 * destinataire et la demande doivent appartenir à l'équipe de l'appareil qui envoie ; le numéro est enregistré sous une
 * seule écriture (+33…), et un numéro impossible est refusé plutôt que de faire échouer l'enregistrement.
 */
export async function createCallTransfer(
  db: Db,
  from: { teamId: number; deviceId: number },
  input: { toDeviceId: number; leadId: number | null; numero: string },
): Promise<TransferResult> {
  if (input.toDeviceId === from.deviceId) return { ok: false, error: 'same_device' };
  const number = toE164(input.numero);
  if (!number) return { ok: false, error: 'invalid_number' };
  const [target] = await db.select({ id: deviceTokens.id }).from(deviceTokens)
    .where(and(eq(deviceTokens.id, input.toDeviceId), eq(deviceTokens.teamId, from.teamId))).limit(1);
  if (!target) return { ok: false, error: 'device_not_found' };
  if (input.leadId !== null) {
    const [lead] = await db.select({ id: leads.id }).from(leads)
      .where(and(eq(leads.id, input.leadId), eq(leads.teamId, from.teamId))).limit(1);
    if (!lead) return { ok: false, error: 'lead_not_found' };
  }
  const [row] = await db.insert(callTransfers).values({
    teamId: from.teamId, leadId: input.leadId, number, fromDeviceId: from.deviceId, toDeviceId: input.toDeviceId, status: 'pending',
  }).returning({ id: callTransfers.id, status: callTransfers.status, createdAt: callTransfers.createdAt });
  return { ok: true, transfer: row! };
}

/** Transferts en attente pour l'appareil destinataire, dans son équipe. */
export async function listPendingTransfers(db: Db, teamId: number, toDeviceId: number) {
  return db.select().from(callTransfers)
    .where(and(eq(callTransfers.teamId, teamId), eq(callTransfers.toDeviceId, toDeviceId), eq(callTransfers.status, 'pending')))
    .orderBy(desc(callTransfers.createdAt));
}

/** Marque un transfert comme livré, une seule fois, par son appareil destinataire. */
export async function markTransferDelivered(db: Db, teamId: number, transferId: number, toDeviceId: number, now = new Date()) {
  const [row] = await db.update(callTransfers)
    .set({ status: 'delivered', deliveredAt: now })
    .where(and(
      eq(callTransfers.id, transferId), eq(callTransfers.teamId, teamId), eq(callTransfers.toDeviceId, toDeviceId), eq(callTransfers.status, 'pending'),
    ))
    .returning({ id: callTransfers.id });
  return row ?? null;
}

/** Un transfert non livré en 10 minutes expire (ménage commun à toutes les équipes, comme celui des appels inconnus). */
export async function expireOldTransfers(db: Db, now = new Date()) {
  const cutoff = new Date(now.getTime() - 10 * 60 * 1000);
  const expired = await db.update(callTransfers)
    .set({ status: 'expired' })
    .where(and(eq(callTransfers.status, 'pending'), lt(callTransfers.createdAt, cutoff)))
    .returning({ id: callTransfers.id });
  return expired.length;
}

/** Détails d'un transfert pour l'appareil qui le reçoit : appareils, numéro, et la fiche si le client est connu. */
export async function getTransferDetails(db: Db, teamId: number, transferId: number, base: string) {
  const [transfer] = await db.select().from(callTransfers)
    .where(and(eq(callTransfers.id, transferId), eq(callTransfers.teamId, teamId))).limit(1);
  if (!transfer) return null;
  const lead = transfer.leadId ? await leadCard(db, teamId, transfer.leadId, base) : null;
  const label = async (id: number) => (await db.select({ label: deviceTokens.label }).from(deviceTokens)
    .where(and(eq(deviceTokens.id, id), eq(deviceTokens.teamId, teamId))).limit(1))[0]?.label ?? 'Appareil inconnu';
  return {
    id: transfer.id,
    number: transfer.number,
    status: transfer.status,
    createdAt: transfer.createdAt.toISOString(),
    fromDevice: await label(transfer.fromDeviceId),
    toDevice: await label(transfer.toDeviceId),
    lead,
  };
}
