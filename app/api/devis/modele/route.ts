import { NextResponse } from 'next/server';
import { requireTeamApi } from '@/lib/calls/api-auth';
import { currentTemplate } from '@/lib/quotes/service';

export const dynamic = 'force-dynamic';

/** Le modèle Word actuel du prestataire. */
export async function GET() {
  const session = await requireTeamApi();
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const template = await currentTemplate(session.teamId);
  if (!template) return NextResponse.json({ error: 'not_found' }, { status: 404 });
  return new NextResponse(new Uint8Array(template.content), {
    headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(template.filename)}`, 'cache-control': 'private, no-store' },
  });
}
