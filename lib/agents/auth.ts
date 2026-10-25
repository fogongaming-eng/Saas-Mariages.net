import 'server-only';

import { sameSecret } from '@/lib/security';

/** Accès de l'équipe d'agents (Paperclip) : « Authorization: Bearer <AGENTS_API_TOKEN> », 32 caractères minimum. */
export function agentsAuthorized(authorization: string | null, env: Record<string, string | undefined> = process.env): boolean {
  const token = env.AGENTS_API_TOKEN?.trim();
  return Boolean(token && token.length >= 32) && sameSecret(authorization, `Bearer ${token}`);
}
