import { NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { createPairing } from '@/lib/calls/pairing';
import { requireTeamApi } from '@/lib/calls/api-auth';

export const dynamic = 'force-dynamic';

// Espace web connecté : nouveau code d'appairage (QR + code en clair), valable 10 minutes.
export async function POST() {
  const session = await requireTeamApi();
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const { code, expiresAt } = await createPairing(session.teamId, session.userId);
  const base = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
  const link = `${base}/appareil?code=${encodeURIComponent(code)}`;
  const qrSvg = await QRCode.toString(link, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#2a1d24', light: '#ffffff' } });
  return NextResponse.json({ code, expiresAt: expiresAt.toISOString(), link, qrSvg, server: base });
}
