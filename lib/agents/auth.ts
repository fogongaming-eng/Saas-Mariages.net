import { createHash, timingSafeEqual } from 'node:crypto';

type Env = Record<string, string | undefined>;

/** Jeton de l'équipe d'agents du fondateur (Paperclip) : 32 caractères au moins, sinon l'accès reste fermé. */
export function agentsToken(env: Env = process.env): string | null {
  const token = env.AGENTS_API_TOKEN?.trim();
  return token && token.length >= 32 ? token : null;
}

/** « Authorization: Bearer <AGENTS_API_TOKEN> », comparé en temps constant. */
export function agentsAuthorized(authorization: string | null, env: Env = process.env): boolean {
  const token = agentsToken(env);
  if (!token || !authorization) return false;
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(authorization.trim()), digest(`Bearer ${token}`));
}
