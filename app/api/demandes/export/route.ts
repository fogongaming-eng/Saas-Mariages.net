import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { leads } from '@/lib/db/schema';
import { attachment } from '@/lib/http';
import { requireTeamApi } from '@/lib/calls/api-auth';
import { leadsCsv } from '@/lib/leads/export';

export const dynamic = 'force-dynamic';

/** Toutes les demandes de l'équipe, en CSV (portabilité des données, sauvegarde, tableur). */
export async function GET() {
  const session = await requireTeamApi();
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const rows = await db.select().from(leads).where(eq(leads.teamId, session.teamId)).orderBy(desc(leads.createdAt)).limit(20_000);
  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(leadsCsv(rows), {
    headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': attachment(`Demandes Aumatly ${stamp}.csv`), 'cache-control': 'private, no-store' },
  });
}
