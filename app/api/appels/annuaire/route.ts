import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db/drizzle';
import { callerDirectory } from '@/lib/calls/service';
import { teamForCallRequest } from '@/lib/calls/http';

export const dynamic = 'force-dynamic';

/** Annuaire de l'équipe pour le téléphone relié : le nom s'affiche sous le numéro, même sans réseau. */
export async function GET(request: NextRequest) {
  const teamId = await teamForCallRequest(request);
  if (!teamId) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const entries = await callerDirectory(db, teamId);
  return NextResponse.json({ generatedAt: new Date().toISOString(), count: entries.length, entries }, { headers: { 'cache-control': 'no-store' } });
}
