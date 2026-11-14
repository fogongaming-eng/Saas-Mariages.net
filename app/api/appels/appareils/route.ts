import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db/drizzle';
import { listDevices } from '@/lib/calls/service';
import { teamForCallRequest } from '@/lib/calls/http';

export const dynamic = 'force-dynamic';

/** Liste les appareils reliés de l'équipe (pour choisir la cible d'un transfert d'appel). */
export async function GET(request: NextRequest) {
  const teamId = await teamForCallRequest(request);
  if (!teamId) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const devices = await listDevices(db, teamId);
  return NextResponse.json({ devices }, { headers: { 'cache-control': 'no-store' } });
}
