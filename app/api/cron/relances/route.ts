import { NextRequest, NextResponse } from 'next/server';
import { cronAuthorized } from '@/lib/security';
import { notifyDueFollowUps, processDueFollowUps } from '@/lib/leads/service';
import { generateDueReports } from '@/lib/reports/service';
import { cleanUp } from '@/lib/housekeeping';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// Appelée par le planificateur (Supabase toutes les heures, ou vercel.json chaque jour) avec
// « Authorization: Bearer CRON_SECRET » : relances, rapports, puis ménage des données inutiles.
export async function GET(request: NextRequest) {
  if (!cronAuthorized(request.headers.get('authorization'))) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const notified = await notifyDueFollowUps();
  const reports = await generateDueReports();
  const cleaned = await cleanUp();
  return NextResponse.json({ ...(await processDueFollowUps()), notified, reports, cleaned });
}
