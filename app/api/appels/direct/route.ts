import { NextRequest, NextResponse } from 'next/server';
import { recentCalls } from '@/lib/calls/lookup';
import { requireTeamApi } from '@/lib/calls/api-auth';

export const dynamic = 'force-dynamic';

// Espace web : appels des 2 dernières minutes (alerte « Appel entrant » sur l'ordinateur).
export async function GET(request: NextRequest) {
  const session = await requireTeamApi();
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const floor = Date.now() - 2 * 60 * 1000;
  const asked = Date.parse(request.nextUrl.searchParams.get('depuis') ?? '');
  const since = new Date(Number.isFinite(asked) ? Math.max(asked, floor) : floor);
  return NextResponse.json({ calls: await recentCalls(session.teamId, since), now: new Date().toISOString() });
}
