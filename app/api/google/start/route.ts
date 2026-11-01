import { NextRequest, NextResponse } from 'next/server';
import { googleLinkResponse } from '@/lib/google/link';
import { RETURN_PATH, appUrl, currentOwner } from '@/lib/google/session';

export const dynamic = 'force-dynamic';

/**
 * Démarre la liaison Google : toutes les applications en une autorisation, d'où que vienne le clic (Connexions,
 * Agenda, Tableur…). Un ancien lien qui ne demandait qu'un service (« ?services=calendar ») relie désormais tout.
 */
export async function GET(request: NextRequest) {
  const back = (code: string) => NextResponse.redirect(appUrl(`${RETURN_PATH}?google=${code}`));
  const owner = await currentOwner();
  if (owner.status === 'anonymous') return NextResponse.redirect(appUrl('/connexion'));
  if (owner.status === 'forbidden') return back('refuse');
  const gmailHistory = request.nextUrl.searchParams.get('gmailHistory') === 'all' ? 'all' : 'recent';
  const response = await googleLinkResponse({ userId: owner.user.id, teamId: owner.team.id, gmailHistory });
  return response ?? back('non_configure');
}
