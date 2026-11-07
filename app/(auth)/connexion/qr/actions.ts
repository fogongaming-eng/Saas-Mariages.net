'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { openSession } from '@/lib/auth/open-session';
import { PROFILE_SESSION_DAYS, ProfileError, consumeLoginToken } from '@/lib/team/profiles';

export type QrState = { error?: string };

/** Appareil lisible pour le journal (« iPhone · Safari »), sans rien garder d'identifiant. */
function deviceLabel(userAgent: string | null): string | null {
  if (!userAgent) return null;
  const system = /iPhone/.test(userAgent) ? 'iPhone' : /iPad/.test(userAgent) ? 'iPad' : /Android/.test(userAgent) ? 'Android'
    : /Macintosh/.test(userAgent) ? 'Mac' : /Windows/.test(userAgent) ? 'Windows' : 'Appareil';
  const browser = /Edg\//.test(userAgent) ? 'Edge' : /Firefox\//.test(userAgent) ? 'Firefox' : /Chrome\//.test(userAgent) ? 'Chrome' : /Safari\//.test(userAgent) ? 'Safari' : 'navigateur';
  return `${system} · ${browser}`;
}

/** Le QR code scanné : le jeton est consommé une fois, puis le profil s'ouvre sur cet appareil, directement sur ses tâches. */
export async function connectProfileAction(_: QrState, formData: FormData): Promise<QrState> {
  const token = String(formData.get('jeton') ?? '');
  let user;
  try {
    user = await consumeLoginToken(token, deviceLabel((await headers()).get('user-agent')));
  } catch (error) {
    if (error instanceof ProfileError) return { error: error.message };
    console.error('Connexion par QR code', error instanceof Error ? error.name : 'erreur inattendue');
    return { error: 'La connexion n’a pas abouti. Réessayez avec un nouveau QR code.' };
  }
  await openSession(user, undefined, { ttlDays: PROFILE_SESSION_DAYS });
  redirect('/dashboard/agenda/taches');
}
