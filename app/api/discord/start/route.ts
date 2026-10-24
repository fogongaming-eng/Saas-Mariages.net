import { NextResponse } from 'next/server';
import { currentOwner, appUrl } from '@/lib/google/session';
import { discordAppReady } from '@/lib/connector/bots';
import { discordAuthorizeUrl, signDiscordState } from '@/lib/connector/discord-link';

export const dynamic = 'force-dynamic';

const RETURN = '/dashboard/automatisations';

/** « Connecter Discord » : page de Discord pour choisir le serveur où ajouter Aumatly. */
export async function GET() {
  const owner = await currentOwner();
  if (owner.status === 'anonymous') return NextResponse.redirect(appUrl('/connexion'));
  if (owner.status === 'forbidden') return NextResponse.redirect(appUrl(`${RETURN}?discord=refuse`));
  if (!discordAppReady()) return NextResponse.redirect(appUrl(`${RETURN}?discord=non_configure`));
  const state = await signDiscordState({ uid: owner.user.id, tid: owner.team.id });
  const response = NextResponse.redirect(discordAuthorizeUrl(appUrl('/api/discord/callback').toString(), state));
  response.cookies.set('discord_state', state, { httpOnly: true, secure: true, sameSite: 'lax', path: '/api/discord', maxAge: 600 });
  return response;
}
