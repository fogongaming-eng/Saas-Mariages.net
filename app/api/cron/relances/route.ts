import { NextRequest, NextResponse } from 'next/server';
import { cronAuthorized } from '@/lib/security';
import { notifyDueFollowUps, processDueFollowUps } from '@/lib/leads/service';
import { generateDueReports } from '@/lib/reports/service';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// Appelée chaque jour par le planificateur (vercel.json) avec « Authorization: Bearer CRON_SECRET ».
export async function GET(request: NextRequest) {
  if (!cronAuthorized(request.headers.get('authorization'))) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const notified = await notifyDueFollowUps();
  const reports = await generateDueReports();
  return NextResponse.json({ ...(await processDueFollowUps()), notified, reports });
}
