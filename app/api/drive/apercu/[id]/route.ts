import { drivePreviewPdf } from '@/lib/drive/preview-service';
import { requireTeam } from '@/lib/team';

export const dynamic = 'force-dynamic';

/**
 * Aperçu d'un fichier du Drive relié, toujours en PDF (le PDF lui-même, ou l'export d'un document, tableur ou
 * présentation Google). La page l'affiche depuis un objet local : aucun cadre vers Google, aucune session Google requise.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(id)) return new Response('Identifiant invalide.', { status: 400 });
  const { team } = await requireTeam();
  const result = await drivePreviewPdf(team.id, id);
  if (!result.ok) return new Response(result.message, { status: result.status, headers: { 'cache-control': 'no-store', 'content-type': 'text/plain; charset=utf-8' } });
  return new Response(result.body, {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': 'inline',
      'cache-control': 'private, max-age=300',
      'x-content-type-options': 'nosniff',
    },
  });
}
