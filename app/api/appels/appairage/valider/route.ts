import { NextRequest, NextResponse } from 'next/server';
import { z } from '@/lib/zod';
import { redeemPairing } from '@/lib/calls/pairing';
import { clientIp, overLimit } from '@/lib/security';

export const dynamic = 'force-dynamic';

const body = z.object({ code: z.string().min(8).max(20), appareil: z.string().trim().max(100).optional() });

// Application mobile : échange le code (lu dans le QR ou saisi) contre son accès. 10 essais / 10 min par adresse IP.
export async function POST(request: NextRequest) {
  if (await overLimit(`appairage:${clientIp(request.headers)}`, 10, 10 * 60 * 1000)) {
    return NextResponse.json({ error: 'trop_d_essais' }, { status: 429 });
  }
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'code_invalide' }, { status: 400 });
  const result = await redeemPairing(parsed.data.code, parsed.data.appareil ?? 'Téléphone Android');
  if (!result) return NextResponse.json({ error: 'code_invalide' }, { status: 400 });
  return NextResponse.json({ token: result.token, equipe: result.teamName, utilisateur: result.userName });
}
