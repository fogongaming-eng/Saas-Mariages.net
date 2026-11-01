import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { desc, eq } from 'drizzle-orm';
import { PageHeader } from '@/components/app/page-header';
import { FichierDocumentEditor } from '@/components/app/fichier-document-editor';
import { aiConfigured } from '@/lib/ai/draft';
import { db } from '@/lib/db/drizzle';
import { leads } from '@/lib/db/schema';
import { readGoogleDocumentById } from '@/lib/google/documents';
import { E2E_DOCUMENT, E2E_DOCUMENT_ID } from '@/lib/google/workbook-fixture';
import { requireTeam } from '@/lib/team';

export const metadata: Metadata = { title: 'Document' };
export const dynamic = 'force-dynamic';

export default async function FichierDocPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(id)) notFound();
  const { team } = await requireTeam();
  // Demandes proposées à l'IA (devis, contrat, compte rendu pour un couple précis).
  const leadOptions = await db.select({ id: leads.id, coupleName: leads.coupleName, weddingDate: leads.weddingDate })
    .from(leads).where(eq(leads.teamId, team.id)).orderBy(desc(leads.createdAt)).limit(100);
  let title = 'Document';
  let content = '';
  let error: string | null = null;
  // Document d'essai réservé aux tests de bout en bout.
  if (id === E2E_DOCUMENT_ID && process.env.E2E_FIXTURES !== '1') notFound();
  try {
    const doc = id === E2E_DOCUMENT_ID ? E2E_DOCUMENT : await readGoogleDocumentById(team.id, id);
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
          <FichierDocumentEditor documentId={id} title={title} content={content} leads={leadOptions} aiReady={aiConfigured()} />
        </div>
      )}
    </>
  );
}
