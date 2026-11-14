import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db/drizzle';
import { teamFromDeviceToken } from '@/lib/calls/service';

export const dynamic = 'force-dynamic';

/** Retourne l'identifiant de l'appareil courant (celui qui présente le token). */
export async function GET(request: NextRequest) {
  const device = await teamFromDeviceToken(db, request.headers.get('authorization'));
  if (!device) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  return NextResponse.json({ deviceId: device.deviceId, teamId: device.teamId }, { headers: { 'cache-control': 'no-store' } });
}
