import 'server-only';

import { notFound } from 'next/navigation';
import { getUser } from '@/lib/db/queries';
import { isAdminEmail } from './service';

/** Espace fondateur : une adresse hors ADMIN_EMAILS voit une page introuvable, pas un refus (rien à deviner). */
export async function requireAdmin() {
  const user = await getUser();
  if (!user || !isAdminEmail(user.email)) notFound();
  return user;
}
