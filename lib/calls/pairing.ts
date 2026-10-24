import 'server-only';

// Appairage d'un téléphone en un geste : l'espace web affiche un QR code (et le même code en clair),
// l'application le lit et reçoit son propre accès, révocable à tout moment depuis Connexions.

import { createHash, randomInt } from 'node:crypto';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { devicePairings, teams, users } from '@/lib/db/schema';
import { createDeviceToken } from './lookup';

// Sans caractères ambigus (0/O, 1/I/L) : facile à recopier si besoin.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const VALIDITY_MS = 10 * 60 * 1000;

export const normalizeCode = (code: string) => code.toUpperCase().replace(/[^0-9A-Z]/g, '');
const hashCode = (code: string) => createHash('sha256').update(`aumatly-appairage:${normalizeCode(code)}`).digest('hex');

/** Nouveau code « XXXX-XXXX » (31⁸ combinaisons), valable 10 minutes, utilisable une fois. */
export async function createPairing(teamId: number, userId: number) {
  const raw = Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  const expiresAt = new Date(Date.now() + VALIDITY_MS);
  await db.insert(devicePairings).values({ teamId, userId, codeHash: hashCode(raw), expiresAt });
  return { code: `${raw.slice(0, 4)}-${raw.slice(4)}`, expiresAt };
}

/** Échange un code valide contre l'accès du téléphone. Null si le code est faux, expiré ou déjà utilisé. */
export async function redeemPairing(code: string, deviceLabel: string) {
  const normalized = normalizeCode(code);
  if (normalized.length !== 8) return null;
  const [pairing] = await db.select().from(devicePairings)
    .where(and(eq(devicePairings.codeHash, hashCode(normalized)), isNull(devicePairings.usedAt), gt(devicePairings.expiresAt, new Date())))
    .limit(1);
  if (!pairing) return null;
  // Usage unique, même si deux téléphones envoient le code en même temps.
  const claimed = await db.update(devicePairings).set({ usedAt: new Date() })
    .where(and(eq(devicePairings.id, pairing.id), isNull(devicePairings.usedAt))).returning({ id: devicePairings.id });
  if (claimed.length === 0) return null;
  const { token } = await createDeviceToken(pairing.teamId, pairing.userId, deviceLabel || 'Téléphone Android');
  const [team] = await db.select({ name: teams.name }).from(teams).where(eq(teams.id, pairing.teamId)).limit(1);
  const [user] = await db.select({ name: users.name, email: users.email }).from(users).where(eq(users.id, pairing.userId)).limit(1);
  return { token, teamName: team?.name ?? 'Aumatly', userName: user?.name || user?.email || '' };
}
