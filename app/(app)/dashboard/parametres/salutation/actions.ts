'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { GREETING_COOKIE, GREETING_MODES } from '@/lib/greeting/mode';
import { cookieSecure } from '@/lib/http/site';
import { requireTeam } from '@/lib/team';

export type GreetingModeResult = { ok: true } | { ok: false; error: string };

const mode = z.enum(GREETING_MODES);

/** Paramètres › Salutation : le choix est gardé un an dans un cookie de ce navigateur, lu par l'Accueil. */
export async function saveGreetingModeAction(value: string): Promise<GreetingModeResult> {
  await requireTeam();
  const parsed = mode.safeParse(value);
  if (!parsed.success) return { ok: false, error: 'Ce choix n’existe pas.' };
  (await cookies()).set(GREETING_COOKIE, parsed.data, {
    maxAge: 365 * 86_400,
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: cookieSecure(),
  });
  revalidatePath('/dashboard');
  return { ok: true };
}
