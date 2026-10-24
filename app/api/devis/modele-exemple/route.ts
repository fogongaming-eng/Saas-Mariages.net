import { NextResponse } from 'next/server';
import { requireTeamApi } from '@/lib/calls/api-auth';
import { defaultTemplate } from '@/lib/quotes/docx';

export const dynamic = 'force-dynamic';

/** Modèle d'exemple avec toutes les balises, à ouvrir dans Word et à mettre à ses couleurs. */
export async function GET() {
  const session = await requireTeamApi();
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  return new NextResponse(new Uint8Array(defaultTemplate()), {
    headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent('Modèle de devis Aumatly.docx')}`, 'cache-control': 'private, no-store' },
  });
}
