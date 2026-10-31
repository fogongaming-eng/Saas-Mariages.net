import { and, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { db } from '@/lib/db/drizzle';
import { businessProfiles, leads, quotes } from '@/lib/db/schema';
import { renderQuotePdf } from '@/lib/quotes/pdf';
import { requireTeam } from '@/lib/team';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { team } = await requireTeam();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) return new NextResponse('Devis introuvable.', { status: 404 });
  const [quote] = await db.select().from(quotes)
    .where(and(eq(quotes.id, id), eq(quotes.teamId, team.id))).limit(1);
  if (!quote) return new NextResponse('Devis introuvable.', { status: 404 });
  const [lead, profile] = await Promise.all([
    db.select().from(leads).where(and(eq(leads.id, quote.leadId), eq(leads.teamId, team.id))).limit(1),
    db.select().from(businessProfiles).where(eq(businessProfiles.teamId, team.id)).limit(1),
  ]);
  if (!lead[0]) return new NextResponse('Demande introuvable.', { status: 404 });
  const document = await renderQuotePdf({ quote, lead: lead[0], team, profile: profile[0] ?? null });
  const url = new URL(request.url);
  const download = url.searchParams.get('download') === '1';
  return new NextResponse(new Uint8Array(document), {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `${download ? 'attachment' : 'inline'}; filename="devis-${team.id}-${quote.id}.pdf"`,
      'cache-control': 'private, no-store',
    },
  });
}
