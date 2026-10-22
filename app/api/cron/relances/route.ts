import { NextRequest, NextResponse } from 'next/server';
import { notifyDueFollowUps, processDueFollowUps } from '@/lib/leads/service';
import { generateDueReports } from '@/lib/reports/service';
import { temporalClient } from '@/lib/workflows/client';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// Appelée chaque jour par le planificateur (vercel.json) avec « Authorization: Bearer CRON_SECRET ».
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const reports = await generateDueReports();
  // Avec Temporal, chaque demande a son workflow qui gère ses relances : on ne les traite pas une seconde fois ici.
  if (await temporalClient()) return NextResponse.json({ relances: 'temporal', reports });
  const notified = await notifyDueFollowUps();
  return NextResponse.json({ ...(await processDueFollowUps()), notified, reports });
}
