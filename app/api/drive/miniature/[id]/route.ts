import { NextRequest } from 'next/server';
import { driveThumbnail } from '@/lib/drive/preview-service';
import { requireTeam } from '@/lib/team';

export const dynamic = 'force-dynamic';

/** Miniature d'un fichier du Drive relié (photo, PDF, document…), servie par Aumatly pour s'afficher partout. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(id)) return new Response('Identifiant invalide.', { status: 400 });
  const { team } = await requireTeam();
  const size = request.nextUrl.searchParams.get('taille') === 'grande' ? 'grande' : 'petite';
  const result = await driveThumbnail(team.id, id, size);
  if (!result.ok) return new Response(result.message, { status: result.status, headers: { 'cache-control': 'no-store', 'content-type': 'text/plain; charset=utf-8' } });
  return new Response(result.body, {
    headers: { 'content-type': result.contentType, 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff' },
  });
}
