import { compare, hash } from 'bcryptjs';
import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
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

type SessionData = {
  user: { id: number };
  expires: string;
};

export async function signToken(payload: SessionData) {
  return await new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('1 day from now')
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

export async function setSession(user: NewUser) {
  const expiresInOneDay = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const session: SessionData = {
    user: { id: user.id! },
    expires: expiresInOneDay.toISOString(),
  };
  const encryptedSession = await signToken(session);
  (await cookies()).set('session', encryptedSession, {
    expires: expiresInOneDay,
    httpOnly: true,
    secure: cookieSecure(),
    sameSite: 'lax',
  });
}

/**
 * Pose le cookie de session HTTP-only directement sur une réponse Next.js (Route Handler).
 * À utiliser dans les API routes qui retournent NextResponse.redirect(), car l'API
 * `cookies()` de next/headers ne s'applique pas sur un objet NextResponse déjà construit.
 */
export async function setSessionOnResponse(response: NextResponse, user: NewUser) {
  const expiresInOneDay = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const session: SessionData = {
    user: { id: user.id! },
    expires: expiresInOneDay.toISOString(),
  };
  const encryptedSession = await signToken(session);
  response.cookies.set('session', encryptedSession, {
    expires: expiresInOneDay,
    httpOnly: true,
    secure: cookieSecure(),
    sameSite: 'lax',
    path: '/',
  });
}
