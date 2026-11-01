import { NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { db } from '@/lib/db/drizzle';
import { createPairing } from '@/lib/calls/service';
import { sessionTeam } from '@/lib/calls/http';
import { baseUrl } from '@/lib/http/site';

export const dynamic = 'force-dynamic';

/** Espace web connecté : nouveau code d'appairage (QR + code en clair), valable 10 minutes, pour un seul téléphone. */
export async function POST() {
  const session = await sessionTeam();
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const { code, expiresAt } = await createPairing(db, session.teamId, session.userId);
  const server = baseUrl();
  const link = `${server}/appareil?code=${encodeURIComponent(code)}`;
  const qrSvg = await QRCode.toString(link, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#050505', light: '#ffffff' } });
  return NextResponse.json({ code, expiresAt: expiresAt.toISOString(), link, qrSvg, server }, { headers: { 'cache-control': 'no-store' } });
}
