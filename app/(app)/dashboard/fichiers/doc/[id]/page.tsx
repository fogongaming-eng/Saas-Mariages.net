import type { Metadata } from 'next';
import { PageHeader } from '@/components/app/page-header';
import { FichierDocumentEditor } from '@/components/app/fichier-document-editor';
import { readGoogleDocumentById } from '@/lib/google/documents';
import { requireTeam } from '@/lib/team';

export const metadata: Metadata = { title: 'Document' };
export const dynamic = 'force-dynamic';

export default async function FichierDocPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { team } = await requireTeam();
  void team;
  let title = 'Document';
  let content = '';
  let error: string | null = null;
  try {
    const doc = await readGoogleDocumentById(team.id, id);
    title = doc.title;
    content = doc.content;
  } catch (caught) {
    error = caught instanceof Error ? caught.message : 'Document indisponible.';
  }
  return (
    <>
      <PageHeader title={title} description="Éditez ce document dans Aumatly." />
      {error ? (
        <p className="text-destructive text-sm" role="alert">{error}</p>
      ) : (
        <div className="border-t pt-6">
          <FichierDocumentEditor documentId={id} title={title} content={content} />
        </div>
      )}
    </>
  );
}
