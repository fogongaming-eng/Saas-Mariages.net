import { NextResponse } from 'next/server';
import { eventsFor, lastEventId } from '@/lib/production/service';
import { requireTeam } from '@/lib/team';

export const dynamic = 'force-dynamic';

/**
 * Indications du membre connecté arrivées après `apres` (nouvelle tâche, temps donné, retour…), demandées toutes les
 * quelques secondes par chacun de ses appareils. Sans `apres` : le point de départ. Seules ses propres indications,
 * dans son espace. Requête courte : rien ne reste ouvert (téléphones en veille, proxys, tests).
 */
export async function GET(request: Request) {
  const { team, user } = await requireTeam();
  const after = Number(new URL(request.url).searchParams.get('apres'));
  const headers = { 'cache-control': 'no-store' };
  if (!Number.isInteger(after) || after < 0 || !new URL(request.url).searchParams.has('apres')) {
    return NextResponse.json({ events: [], last: await lastEventId(team.id, user.id) }, { headers });
  }
  const events = (await eventsFor(team.id, user.id, { afterId: after, limit: 20 })).reverse();
  return NextResponse.json({ events, last: events.at(-1)?.id ?? after }, { headers });
}
