import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db/drizzle';
import { expireOldTransfers, getTransferDetails, listPendingTransfers, markTransferDelivered, teamFromDeviceToken } from '@/lib/calls/service';
import { baseUrl } from '@/lib/http/site';

export const dynamic = 'force-dynamic';

/** Téléphone relié : transferts d'appel en attente pour cet appareil. */
export async function GET(request: NextRequest) {
  const device = await teamFromDeviceToken(db, request.headers.get('authorization'));
  if (!device) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  await expireOldTransfers(db);
  const pending = await listPendingTransfers(db, device.teamId, device.deviceId);
  const details = await Promise.all(pending.map((transfer) => getTransferDetails(db, device.teamId, transfer.id, baseUrl())));
  return NextResponse.json({ transfers: details.filter(Boolean) }, { headers: { 'cache-control': 'no-store' } });
}

/** Téléphone relié : le transfert `?id=` est bien arrivé (une seule fois, par son destinataire). */
export async function POST(request: NextRequest) {
  const device = await teamFromDeviceToken(db, request.headers.get('authorization'));
  if (!device) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const transferId = Number(request.nextUrl.searchParams.get('id'));
  if (!Number.isInteger(transferId) || transferId <= 0) return NextResponse.json({ error: 'missing_id' }, { status: 400 });
  const row = await markTransferDelivered(db, device.teamId, transferId, device.deviceId);
  if (!row) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  return NextResponse.json({ ok: true }, { headers: { 'cache-control': 'no-store' } });
}
