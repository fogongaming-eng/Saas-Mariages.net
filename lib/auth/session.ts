import { compare, hash } from 'bcryptjs';
import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { NewUser } from '@/lib/db/schema';
import { cookieSecure } from '@/lib/http/site';

// `npm run demarrer` crée AUTH_SECRET s'il manque. Repli local uniquement : en production, pas de secret = pas de session.
const key = new TextEncoder().encode(process.env.AUTH_SECRET || (process.env.NODE_ENV === 'production' ? '' : 'aumatly-dev-local-uniquement'));
const SALT_ROUNDS = 10;

export async function hashPassword(password: string) {
  return hash(password, SALT_ROUNDS);
}

export async function comparePasswords(
  plainTextPassword: string,
  hashedPassword: string
) {
  return compare(plainTextPassword, hashedPassword);
}

export type SessionData = {
  user: { id: number };
  expires: string;
  /** Début de la session (garde sa valeur quand le cookie est prolongé) : sert à déconnecter les appareils d'un profil. */
  since?: string;
  /** Durée de vie glissante, en jours (1 par défaut ; plus pour un appareil connecté à un profil par QR code). */
  ttlDays?: number;
};

export const sessionTtlDays = (data: Pick<SessionData, 'ttlDays'>) => Math.min(Math.max(Math.round(data.ttlDays ?? 1), 1), 60);

export async function signToken(payload: SessionData) {
  return await new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${sessionTtlDays(payload)}d`)
    .sign(key);
}

export async function verifyToken(input: string) {
  const { payload } = await jwtVerify(input, key, {
    algorithms: ['HS256'],
  });
  return payload as SessionData;
}

export async function getSession() {
  const session = (await cookies()).get('session')?.value;
  if (!session) return null;
  return await verifyToken(session);
}

export async function setSession(user: NewUser, options: { ttlDays?: number } = {}) {
  const ttlDays = sessionTtlDays(options);
  const expires = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);
  const session: SessionData = {
    user: { id: user.id! },
    expires: expires.toISOString(),
    since: new Date().toISOString(),
    ...(ttlDays > 1 ? { ttlDays } : {}),
  };
  const encryptedSession = await signToken(session);
  (await cookies()).set('session', encryptedSession, {
    expires,
    httpOnly: true,
    secure: cookieSecure(),
    sameSite: 'lax',
  });
}

/** Une session ouverte avant la déconnexion des appareils (ou sans date de début, quand une déconnexion existe) est refusée. */
export function sessionRevoked(data: Pick<SessionData, 'since'>, validAfter: Date | null | undefined): boolean {
  if (!validAfter) return false;
  const since = data.since ? new Date(data.since).getTime() : Number.NaN;
  return !Number.isFinite(since) || since < validAfter.getTime();
}
