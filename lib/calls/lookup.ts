import 'server-only';

// Identification d'un appelant : à partir du numéro qui appelle, retrouver le couple et sa demande.
// Utilisé par la fiche d'appel (/dashboard/appel), l'API de l'application mobile et l'annuaire
// téléchargé par le téléphone (affichage du nom sous le numéro, même hors connexion).

import { createHash, randomBytes } from 'node:crypto';
import { and, desc, eq, isNotNull } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { deviceTokens, leads, teamMembers, type Lead } from '@/lib/db/schema';
import { callerLabel } from '@/lib/google/api';
import { formatPhone, toE164 } from '@/lib/phone';
import { sameSecret } from '@/lib/security';

const baseUrl = () => (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');

export type CallerMatch = {
  leadId: number;
  name: string; // ligne principale : « Léa & Thomas »
  label: string; // ligne grise : « Mariages.net · 14 juin 2027 · Lyon »
  status: Lead['status'];
  url: string; // toute l'offre
};

export function toMatch(lead: Lead): CallerMatch {
  return { leadId: lead.id, name: lead.coupleName, label: callerLabel(lead), status: lead.status, url: `${baseUrl()}/dashboard/demandes/${lead.id}` };
}

/** Demandes de l'équipe portant ce numéro, la plus récente d'abord. */
export async function findLeadsByPhone(teamId: number, raw: string | null | undefined): Promise<{ number: string | null; leads: Lead[] }> {
  const number = toE164(raw);
  if (!number) return { number: null, leads: [] };
  const rows = await db.select().from(leads).where(and(eq(leads.teamId, teamId), eq(leads.phoneE164, number))).orderBy(desc(leads.createdAt)).limit(10);
  return { number, leads: rows };
}

/** Annuaire complet de l'équipe (numéro → nom + ligne grise), pour l'identification hors connexion du téléphone. */
export async function callerDirectory(teamId: number) {
  const rows = await db.select().from(leads).where(and(eq(leads.teamId, teamId), isNotNull(leads.phoneE164))).orderBy(desc(leads.createdAt)).limit(5000);
  const seen = new Set<string>();
  const entries: { number: string; display: string; name: string; label: string; leadId: number }[] = [];
  for (const lead of rows) {
    if (!lead.phoneE164 || seen.has(lead.phoneE164)) continue; // un numéro = la demande la plus récente
    seen.add(lead.phoneE164);
    const label = callerLabel(lead);
    entries.push({ number: lead.phoneE164, display: formatPhone(lead.phoneE164), name: lead.coupleName, label, leadId: lead.id });
  }
  // iOS (Call Directory) exige les numéros en ordre croissant.
  return entries.sort((a, b) => Number(a.number.slice(1)) - Number(b.number.slice(1)));
}

// ── Jetons de l'application mobile ───────────────────────────────────────────────────────────

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** Nouveau jeton (montré une seule fois) ; seule son empreinte est enregistrée. */
export async function createDeviceToken(teamId: number, userId: number, label: string) {
  const token = `aum_${randomBytes(32).toString('base64url')}`;
  const [row] = await db.insert(deviceTokens).values({ teamId, userId, label: label.slice(0, 100), tokenHash: hashToken(token) }).returning();
  return { id: row.id, token };
}

/** « Authorization: Bearer aum_… » → équipe et utilisateur, si le jeton est valide et l'utilisateur toujours membre. */
export async function teamFromDeviceToken(authorization: string | null): Promise<{ teamId: number; userId: number } | null> {
  const token = authorization?.match(/^Bearer (aum_[\w-]{20,80})$/)?.[1];
  if (!token) return null;
  const digest = hashToken(token);
  const [row] = await db.select().from(deviceTokens).where(eq(deviceTokens.tokenHash, digest)).limit(1);
  if (!row || !sameSecret(row.tokenHash, digest)) return null;
  const [member] = await db.select().from(teamMembers).where(and(eq(teamMembers.userId, row.userId), eq(teamMembers.teamId, row.teamId))).limit(1);
  if (!member) return null;
  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 60_000) {
    await db.update(deviceTokens).set({ lastUsedAt: new Date() }).where(eq(deviceTokens.id, row.id));
  }
  return { teamId: row.teamId, userId: row.userId };
}

/** Équipe de la requête : session de l'application web, ou jeton de l'application mobile. */
export async function teamForCallRequest(request: Request): Promise<number | null> {
  const fromDevice = await teamFromDeviceToken(request.headers.get('authorization'));
  if (fromDevice) return fromDevice.teamId;
  const { getUser } = await import('@/lib/db/queries');
  const user = await getUser();
  if (!user) return null;
  const [member] = await db.select({ teamId: teamMembers.teamId }).from(teamMembers).where(eq(teamMembers.userId, user.id)).limit(1);
  return member?.teamId ?? null;
}
