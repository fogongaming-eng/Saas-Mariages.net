import 'server-only';

import { headers } from 'next/headers';
import { auth } from './auth';

/** Session Better Auth de la requête en cours (ou null). Vérifiée en base, révocable. */
export async function getSession() {
  return auth.api.getSession({ headers: await headers() });
}

/** Identifiant numérique de l'utilisateur connecté, ou null. */
export async function getSessionUserId(): Promise<number | null> {
  const session = await getSession();
  const id = Number(session?.user.id);
  return Number.isInteger(id) && id > 0 ? id : null;
}
