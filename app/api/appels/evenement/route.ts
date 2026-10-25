import { NextRequest, NextResponse } from 'next/server';
import { z } from '@/lib/zod';
import { recordCallEvent, teamFromDeviceToken } from '@/lib/calls/lookup';

export const dynamic = 'force-dynamic';

const body = z.object({ numero: z.string().min(3).max(40), etat: z.enum(['sonne', 'decroche', 'termine']) });

// Le téléphone signale un appel : l'espace web ouvert sur l'ordinateur l'affiche aussitôt.
export async function POST(request: NextRequest) {
  const device = await teamFromDeviceToken(request.headers.get('authorization'));
  if (!device) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'invalid' }, { status: 400 });
  const result = await recordCallEvent(device.teamId, device.deviceId, parsed.data.numero, parsed.data.etat);
  if (!result) return NextResponse.json({ error: 'numero_invalide' }, { status: 400 });
  return NextResponse.json({ found: Boolean(result.caller), number: result.number, caller: result.caller });
}
