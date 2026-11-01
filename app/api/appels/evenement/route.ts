import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db/drizzle';
import { CALL_STATES } from '@/lib/db/schema';
import { recordCallEvent, teamFromDeviceToken } from '@/lib/calls/service';
import { baseUrl } from '@/lib/http/site';

export const dynamic = 'force-dynamic';

const Body = z.object({ numero: z.string().min(3).max(40), etat: z.enum(CALL_STATES) });

/** Le téléphone relié signale un appel : l'espace web ouvert sur l'ordinateur l'affiche aussitôt. */
export async function POST(request: NextRequest) {
  const device = await teamFromDeviceToken(db, request.headers.get('authorization'));
  if (!device) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'invalid' }, { status: 400 });
  const result = await recordCallEvent(db, device.teamId, device.deviceId, parsed.data.numero, parsed.data.etat, baseUrl());
  if (!result) return NextResponse.json({ error: 'numero_invalide' }, { status: 400 });
  return NextResponse.json({ found: Boolean(result.caller), number: result.number, caller: result.caller });
}
