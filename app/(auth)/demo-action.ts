'use server';

import { db } from '@/lib/db/drizzle';
import { users } from '@/lib/db/schema';
import { setSession } from '@/lib/auth/session';
import { eq, and, isNull } from 'drizzle-orm';
import { redirect } from 'next/navigation';

export async function startDemo() {
  if (process.env.NODE_ENV === 'production' && process.env.SEED_DEMO !== '1') {
    redirect('/connexion');
  }

  const user = await db.query.users.findFirst({
    where: and(eq(users.email, 'demo@aumatly.fr'), isNull(users.deletedAt)),
  });

  if (!user) {
    redirect('/connexion?demo=absent');
  }

  await setSession(user);
  redirect('/dashboard');
}
