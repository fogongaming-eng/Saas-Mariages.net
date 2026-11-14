import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db/drizzle';
import { createCallTransfer, teamFromDeviceToken } from '@/lib/calls/service';

export const dynamic = 'force-dynamic';

const Body = z.object({
  leadId: z.number().int().positive().optional(),
  numero: z.string().min(3).max(40),
  toDeviceId: z.number().int().positive(),
});

const STATUS = { same_device: 400, invalid_number: 400, device_not_found: 404, lead_not_found: 404 } as const;

/** Téléphone relié : transfère l'appel (numéro et fiche) vers un autre appareil de l'équipe. */
export async function POST(request: NextRequest) {
  const device = await teamFromDeviceToken(db, request.headers.get('authorization'));
  if (!device) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'invalid' }, { status: 400 });
  const { leadId, numero, toDeviceId } = parsed.data;
  const result = await createCallTransfer(db, device, { toDeviceId, leadId: leadId ?? null, numero });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: STATUS[result.error] });
  return NextResponse.json({ transfer: result.transfer }, { headers: { 'cache-control': 'no-store' } });
}
