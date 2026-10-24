'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { auth } from '@/lib/auth/auth';

// Compte de démonstration (local uniquement) : identifiants publics créés par « npm run db:seed ».
const DEMO_EMAIL = 'demo@aumatly.fr';
const DEMO_PASSWORD = 'demo-aumatly-2026';

export async function startDemo() {
  if (process.env.NODE_ENV === 'production' && process.env.SEED_DEMO !== '1') redirect('/connexion');
  try {
    await auth.api.signInEmail({ body: { email: DEMO_EMAIL, password: DEMO_PASSWORD }, headers: await headers() });
  } catch {
    redirect('/connexion?demo=absent');
  }
  redirect('/dashboard');
}
