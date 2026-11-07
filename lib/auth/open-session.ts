import 'server-only';

import { and, eq } from 'drizzle-orm';
import { headers } from 'next/headers';
import { betterAuthInstance } from '@/lib/auth/better-auth';
import { setSession } from '@/lib/auth/session';
import { db } from '@/lib/db/drizzle';
import { authAccounts, type User } from '@/lib/db/schema';

/**
 * Ouvre la session de `user` dans ce navigateur, quel que soit le compte connecté avant.
 *
 * Deux témoins de session coexistent pendant la migration vers Better Auth, et `getUser()` lit Better Auth en
 * premier. Une connexion qui ne posait que l'ancien témoin (Google, inscription, démo, nouveau mot de passe)
 * laissait donc prioritaire la session Better Auth du compte précédent : on restait dans l'ancien espace.
 * Ici, après chaque connexion, la session Better Auth appartient au même compte ou n'existe plus.
 *
 * `password` : mot de passe déjà vérifié par l'appelant ; sans lui (Google, démo), seule l'ancienne session
 * Better Auth est fermée.
 */
export async function openSession(user: User, password?: string, options: { ttlDays?: number } = {}): Promise<void> {
  const requestHeaders = await headers();
  const opened = password ? await openBetterAuthSession(user, password, requestHeaders) : false;
  if (!opened) {
    try {
      await betterAuthInstance.api.signOut({ headers: requestHeaders });
    } catch (error) {
      console.error('Fermeture de l’ancienne session impossible', errorCode(error));
    }
  }
  await setSession(user, options);
}

/** Code d'erreur Better Auth (ex. INVALID_EMAIL_OR_PASSWORD), jamais de donnée personnelle ni de secret. */
function errorCode(error: unknown): string {
  const code = (error as { body?: { code?: unknown } } | null)?.body?.code;
  if (typeof code === 'string') return code;
  return error instanceof Error ? error.name : 'erreur';
}

async function openBetterAuthSession(user: User, password: string, requestHeaders: Headers): Promise<boolean> {
  const attempt = async () => {
    await betterAuthInstance.api.signInEmail({ body: { email: user.email, password }, headers: requestHeaders });
    return true;
  };
  try {
    return await attempt();
  } catch {
    // Le mot de passe vient d'être vérifié sur le compte : l'identifiant Better Auth est absent ou n'a pas suivi
    // un changement de mot de passe. On le réaligne, puis on réessaie une fois.
  }
  try {
    const updated = await db.update(authAccounts)
      .set({ password: user.passwordHash, updatedAt: new Date() })
      .where(and(eq(authAccounts.userId, user.id), eq(authAccounts.providerId, 'credential')))
      .returning({ id: authAccounts.id });
    if (updated.length === 0) {
      await db.insert(authAccounts).values({
        id: `credential-${user.id}`, accountId: String(user.id), providerId: 'credential', userId: user.id, password: user.passwordHash,
      }).onConflictDoNothing();
    }
    return await attempt();
  } catch (error) {
    // La connexion reste possible avec le témoin historique ; l'ancienne session Better Auth sera fermée.
    console.error('Session Better Auth impossible', errorCode(error));
    return false;
  }
}
