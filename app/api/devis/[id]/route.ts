import { NextRequest, NextResponse } from 'next/server';
import { requireTeamApi } from '@/lib/calls/api-auth';
import { quoteFile } from '@/lib/quotes/service';

export const dynamic = 'force-dynamic';

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** Téléchargement d'un devis généré (équipe propriétaire uniquement). */
export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireTeamApi();
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const quote = await quoteFile(session.teamId, Number((await params).id));
  if (!quote) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  return new NextResponse(new Uint8Array(quote.file), {
    headers: { 'content-type': DOCX, 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(quote.filename)}`, 'cache-control': 'private, no-store' },
  });
}
