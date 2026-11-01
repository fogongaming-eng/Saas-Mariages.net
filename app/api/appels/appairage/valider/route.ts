import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db/drizzle';
import { redeemPairing } from '@/lib/calls/service';
import { tooManyPairingAttempts } from '@/lib/calls/http';

export const dynamic = 'force-dynamic';

const Body = z.object({ code: z.string().min(8).max(20), appareil: z.string().trim().max(100).optional() });

/** Application Android : échange le code (lu dans le QR ou saisi) contre l'accès de ce téléphone. */
export async function POST(request: NextRequest) {
  if (tooManyPairingAttempts(request)) return NextResponse.json({ error: 'trop_d_essais' }, { status: 429 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'code_invalide' }, { status: 400 });
  const result = await redeemPairing(db, parsed.data.code, parsed.data.appareil ?? 'Téléphone Android');
  if (!result) return NextResponse.json({ error: 'code_invalide' }, { status: 400 });
  return NextResponse.json({ token: result.token, equipe: result.teamName, utilisateur: result.userName }, { headers: { 'cache-control': 'no-store' } });
}
